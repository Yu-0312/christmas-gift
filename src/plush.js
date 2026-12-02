import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Character studies based on Bon Ton Toys' official Miffy dress plush,
 * San-X's standing Rilakkuma product sheet, and the supplied snowy-owl photo.
 * Heads and bodies are smooth implicit sculptures. Embroidery is projected
 * onto the actual surface, so eyes and mouths cannot sink into the stuffing.
 */
const shapeCache = new Map(), materialCache = new Map();
let textile, pileHeight, knitHeight;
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
    const fibre=noise[y*256+x]*.5+noise[((y+1)%256)*256+x]*.3+noise[((y+2)%256)*256+x]*.2;
    const gx=Math.floor(x/8)*8,gy=Math.floor(y/8)*8,fx=THREE.MathUtils.smoothstep(x%8,0,8),fy=THREE.MathUtils.smoothstep(y%8,0,8);
    const sample=(xx,yy)=>noise[(yy%256)*256+(xx%256)];
    const tuft=THREE.MathUtils.lerp(THREE.MathUtils.lerp(sample(gx,gy),sample(gx+8,gy),fx),THREE.MathUtils.lerp(sample(gx,gy+8),sample(gx+8,gy+8),fx),fy);
    const h=fibre*.65+tuft*.35;
    const v=Math.round(35+h*190),i=(y*256+x)*4;
    im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);pileHeight=new THREE.CanvasTexture(c);pileHeight.wrapS=pileHeight.wrapT=THREE.RepeatWrapping;pileHeight.repeat.set(2.5,2.5);
  return pileHeight;
}
function knitHeightTexture() {
  if(knitHeight)return knitHeight;
  const size=128,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const u=(x%16)/16,v=(y%16)/16;
    const left=Math.exp(-(((u-(.28+.20*v))/.10)**2)),right=Math.exp(-(((u-(.72-.20*v))/.10)**2));
    const height=Math.round(65+158*Math.max(left,right)*Math.sin(Math.PI*v)**.35),i=(y*size+x)*4;
    data[i]=data[i+1]=data[i+2]=height;data[i+3]=255;
  }
  knitHeight=new THREE.DataTexture(data,size,size);knitHeight.needsUpdate=true;knitHeight.wrapS=knitHeight.wrapT=THREE.RepeatWrapping;
  knitHeight.minFilter=THREE.LinearMipmapLinearFilter;knitHeight.magFilter=THREE.LinearFilter;knitHeight.generateMipmaps=true;
  return knitHeight;
}
function knittedFabric(color) {
  const key=`knitted-wool:${color}`;
  if(!materialCache.has(key)) {
    const material=fabric(color).clone();material.bumpMap=knitHeightTexture();material.bumpScale=.00045;
    material.roughness=1;material.specularIntensity=.12;material.sheen=.48;material.userData.pile=false;materialCache.set(key,material);
  }
  return materialCache.get(key);
}
function fabric(color, stitch = false) {
  const key = `${color}:${stitch}`;
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshPhysicalMaterial({
    color, map: clothTexture(), bumpMap: pileHeightTexture(), bumpScale: stitch ? .00020 : .00160,
    roughness: .985, metalness: 0, specularIntensity: stitch ? .10 : .16, sheen: stitch ? .12 : .52,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff),.60), sheenRoughness: .96,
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
function softClothPatch(parent,sdf,color,edgeColor,cx,cy,rx,ry,surface=null) {
  // Sewn appliqué: the loft and thread colour ease back into the body over
  // the outer few millimetres, instead of leaving a second hard oval rim.
  // All colour lives on vertices, so belly and foot fabric can share a draw.
  const key='soft-applique-vertex-colour';
  if(!materialCache.has(key)) {
    const material=fabric(0xffffff,true).clone();material.vertexColors=true;
    material.roughness=.96;material.sheen=.32;material.userData.pile=false;
    materialCache.set(key,material);
  }
  const rings=24,segments=64,positions=[],uvs=[],colors=[],indices=[];
  const cloth=new THREE.Color(color),edge=new THREE.Color(edgeColor),shade=new THREE.Color();
  for(let ring=0;ring<=rings;ring++)for(let i=0;i<segments;i++) {
    const r=ring/rings,a=i/segments*Math.PI*2;
    const contour=1+.007*Math.cos(a*3)+.004*Math.sin(a*5);
    const x=cx+Math.cos(a)*rx*r*contour,y=cy+Math.sin(a)*ry*r*contour;
    const lift=.00035+.0012*(1-r*r);
    if(surface)positions.push(...surface(x,y,lift));else positions.push(x,y,front(sdf,x,y)+lift);
    uvs.push(.5+Math.cos(a)*r*.5,.5+Math.sin(a)*r*.5);
    shade.copy(cloth).lerp(edge,THREE.MathUtils.smoothstep(r,.925,1));colors.push(shade.r,shade.g,shade.b);
  }
  for(let ring=0;ring<rings;ring++)for(let i=0;i<segments;i++) {
    const a=ring*segments+i,b=ring*segments+(i+1)%segments,c=a+segments,d=b+segments;
    if(ring>0)indices.push(a,c,b);indices.push(b,c,d);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(new Float32Array(positions.length),3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const patch=mesh(parent,geometry,materialCache.get(key));patch.castShadow=false;patch.receiveShadow=false;return patch;
}
function owlEye(parent,sdf,x,y,radius,faceSurface=null) {
  // A shallow amber safety eye, nestled into the sculpted socket. The iris is
  // a real continuous cap; neither a black button nor a stack of glass balls.
  const rings=16,segments=48,position=[],uv=[],colors=[],indices=[];
  const pupil=new THREE.Color(0x080a08),amber=new THREE.Color(0x8e7d47),inner=new THREE.Color(0x655b37),rim=new THREE.Color(0x494b3b),thread=new THREE.Color(0xb8b39f),color=new THREE.Color();
  const surface=(px,py)=>{
    const r2=((px-x)/radius)**2+((py-y)/radius)**2;
    return (faceSurface?faceSurface(px,py):front(sdf,px,py))+.00085+.0026*Math.max(0,1-r2);
  };
  for(let ring=0;ring<=rings;ring++)for(let i=0;i<segments;i++) {
    const r=ring<=12?ring/12*.84:.84+(ring-12)/4*.16,a=i*Math.PI*2/segments,px=x+Math.cos(a)*r*radius,py=y+Math.sin(a)*r*radius;
    position.push(px,py,surface(px,py));uv.push(.5+Math.cos(a)*r*.5,.5+Math.sin(a)*r*.5);
    if(r<=.84)color.copy(pupil);
    else {
      const radial=THREE.MathUtils.smoothstep(r,.84,.90),fleck=.07*Math.sin(a*39+.6*Math.sin(a*13));
      color.copy(inner).lerp(amber,THREE.MathUtils.clamp(radial+fleck,0,1));
      color.lerp(rim,THREE.MathUtils.smoothstep(r,.93,1));
      // The submillimetre sewn edge has tiny thread variation, not an extra
      // raised eyeliner ring. Keep the black pupil and narrow amber identity.
      color.lerp(thread,THREE.MathUtils.smoothstep(r,.955,1)*(.48+.06*Math.cos(a*24)));
    }
    colors.push(color.r,color.g,color.b);
  }
  for(let ring=0;ring<rings;ring++)for(let i=0;i<segments;i++) {
    const a=ring*segments+i,b=ring*segments+(i+1)%segments,c=a+segments,d=b+segments;
    if(ring>0)indices.push(a,c,b);indices.push(b,c,d);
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
    const px=x-.0052+gp.getX(i)*.0020,py=y+.0060+gp.getY(i)*.0021;
    gp.setXYZ(i,px,py,surface(px,py)+.0003);
  }
  glint.computeVertexNormals();const highlight=mesh(parent,glint,materialCache.get(glintKey));highlight.castShadow=false;highlight.receiveShadow=false;
}

// One shallow oval face with a small brow cleft, sculpted into the head rather
// than attached as two white balls or a pointed barn-owl mask.
const owlFaceRadius=(x,y)=>Math.hypot(x/.112,(y-.100)/.078)+.085*Math.exp(-((x/.022)**2))*THREE.MathUtils.smoothstep(y,.116,.157);
const owlFaceWeight=(x,y)=>1-THREE.MathUtils.smoothstep(owlFaceRadius(x,y),.86,1.20);
const owlFeatherSpots=[
  [.003,.211,.008,.004,-.1],[-.027,.198,.009,.004,-.20],[.030,.198,.008,.004,.18],
  [-.053,.180,.010,.004,-.30],[.004,.183,.009,.004,.08],[.060,.179,.010,.004,.26],
  [-.031,.166,.009,.004,-.15],[.032,.164,.009,.004,.18],
  [-.117,.143,.005,.003,-.45],[.119,.128,.005,.003,.43],
  [-.018,-.012,.006,.003,-.12],[.014,-.054,.006,.003,.14],[-.010,-.080,.005,.003,-.22],
];
const owlIvory=new THREE.Color(0xf0ede3),owlWhite=new THREE.Color(0xfffdf7);
function owlDye(x,y,z,out=new THREE.Color()) {
  const frontness=THREE.MathUtils.smoothstep(z,.012,.060);
  return out.copy(owlIvory).lerp(owlWhite,owlFaceWeight(x,y)*frontness*.82);
}
function owlMarkingMask(p) {
  if(p.z<.027)return false;
  return owlFeatherSpots.some(([x,y,rx,ry,a])=>{
    const dx=p.x-x,dy=p.y-y;
    return ((dx*Math.cos(a)+dy*Math.sin(a))/(rx+.0008))**2+((-dx*Math.sin(a)+dy*Math.cos(a))/(ry+.0015))**2<1;
  });
}
function owlEmbroidery(parent,sdf,spots) {
  // A softly scalloped satin stitch lies less than a millimetre above the
  // actual cloth surface. No dark fibre cards: markings cannot float as flecks.
  const material=fabric(0x55574e,true),segments=32,rings=4;
  for(const [cx,cy,rx,ry,angle] of spots) {
    const positions=[cx,cy,front(sdf,cx,cy)+.00055],uv=[.5,.5],indices=[];
    for(let ring=1;ring<=rings;ring++)for(let col=0;col<segments;col++) {
      const a=col/segments*Math.PI*2,r=ring/rings,xx=Math.cos(a)*rx*r;
      const yy=(Math.sin(a)*.64+.30*Math.abs(Math.cos(a))-.14)*ry*r;
      const x=cx+xx*Math.cos(angle)-yy*Math.sin(angle),y=cy+xx*Math.sin(angle)+yy*Math.cos(angle);
      positions.push(x,y,front(sdf,x,y)+.00045+.00020*(1-r*r));uv.push(.5+xx/(2*rx),.5+yy/(2*ry));
    }
    for(let col=0;col<segments;col++)indices.push(0,1+col,1+(col+1)%segments);
    for(let ring=1;ring<rings;ring++)for(let col=0;col<segments;col++) {
      const a=1+(ring-1)*segments+col,b=1+(ring-1)*segments+(col+1)%segments,c=a+segments,d=b+segments;
      indices.push(a,c,b,b,c,d);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
    const marking=mesh(parent,geometry,material);marking.castShadow=false;marking.receiveShadow=false;
  }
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
  // uses three visible triangles; the former fourth face had two identical
  // tip vertices and zero area. Keep the same outward lighting normal.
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
    const isFace=face&&base.z>.055&&base.y>.0&&base.y<.178&&owlFaceWeight(base.x,base.y)>.35;
    if(face&&base.z>.05&&((((Math.abs(base.x)-.052)/.028)**2+((base.y-.105)/.028)**2<1.02)||(Math.abs(base.x)<.009&&base.y>.047&&base.y<.091)))continue;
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
    const len=length*(.55+random()*.75)*(isFace?.22:crown?1.05:1),width=.00028+random()*.00022;
    const puff=isFace?.32:crown?.80:.52;
    const points=[];
    for(const [t,w] of [[0,1],[.53,.70],[1,0]]) {
      const center=base.clone().addScaledVector(normal,.0003+len*puff*Math.sin(t*Math.PI*.52)).addScaledVector(groom,len*t*(isFace?.85:crown?.24:.70));
      if(w===0)points.push(center);else for(const sign of [-1,1])points.push(center.clone().addScaledVector(across,width*w*sign));
    }
    dye(base.x,base.y,base.z,color);
    color.multiplyScalar(.975+random()*.045);
    for(const j of [0,1,2,1,3,2,2,3,4]) {positions.push(...points[j].toArray());normals.push(normal.x,normal.y,normal.z);colors.push(color.r,color.g,color.b);uvs.push(j<4?j%2:.5,j<2?0:j<4?.53:1);}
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
  headSkin.userData.pileLength=1.12;
  headSkin.userData.pileMask=p=>p.z>0&&((Math.abs(Math.abs(p.x)-.052)<.012&&Math.abs(p.y+.024)<.015)||(Math.abs(p.x)<.017&&p.y>-.067&&p.y<-.037));
  // Facial proportions measured against the official 24 cm dress plush.
  for(const s of [-1,1])ovalPatch(head,headSdf,black,s*.052,-.024,.0072,.010);
  stitchLine(head,headSdf,black,[[-.012,-.043],[0,-.052],[.012,-.061]],.0041);
  stitchLine(head,headSdf,black,[[.012,-.043],[0,-.052],[-.012,-.061]],.0041,.0013);
  // Rounded, padded A-line cloth body. No narrow waist or cylindrical toy arms.
  const bodySdf=(x,y,z)=>{
    const t=THREE.MathUtils.clamp((y-.06)/.18,0,1);
    // A gently widening hem reads as the classic dress rather than a box.
    let d=superEllipsoid(x,y-.144,z,.118-.043*t,.096,.071,2.8);
    for(const side of [-1,1]) {
      const xx=x-side*.097, yy=y-.187, a=side*.62;
      d=smoothMin(d,ellipsoid(xx*Math.cos(a)+yy*Math.sin(a),-xx*Math.sin(a)+yy*Math.cos(a),z,.031,.039,.035),.024);
    }
    return d;
  };
  mesh(root,sculpt('miffy-dress-five-pass-r1',bodySdf,[0,.14,0],.30,82),orange);
  const hemThread=fabric(new THREE.Color(variant.dress??0xf27630).multiplyScalar(.92).getHex(),true);
  plushSeam(root,bodySdf,hemThread,[[-.080,.078],[-.040,.069],[0,.068],[.040,.069],[.080,.078]],.0007);
  for(const s of [-1,1]) {
    ball(root,white,[s*.052,.035,.015],[.047,.036,.055]);
    ball(root,white,[s*.124,.166,.008],[.031,.029,.031],[0,0,s*.68]);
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
  headSkin.userData.pileDensity=1.35;headSkin.userData.pileLength=1.35;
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
      // Short stuffed feet have a broad, stable sole and a rounded toe; they
      // are not spheres with yellow coins attached to the front.
      d=smoothMin(d,superEllipsoid(x-s*.059,y-.034,z-.043,.047,.034,.061,2.6),.014);
      // A narrow shoulder flows into a short rounded paw. Keeping a visible
      // soft underarm makes the limb read as an arm rather than a shoulder ball.
      const ax=s*.091,ay=.194,az=-.003,dx=s*.036,dy=-.065,dz=.015;
      const t=THREE.MathUtils.clamp(((x-ax)*dx+(y-ay)*dy+(z-az)*dz)/(dx*dx+dy*dy+dz*dz),0,1);
      const radius=.027+.004*THREE.MathUtils.smoothstep(t,.2,1);
      const arm=Math.hypot(x-ax-dx*t,y-ay-dy*t,(z-az-dz*t)*1.08)-radius;
      d=smoothMin(d,arm,.012);
    }
    return d;
  };
  const bodySkin=mesh(root,sculpt('rilakkuma-body-five-pass-r5',bodySdf,[0,.13,0],.37,96),brown);
  bodySkin.userData.pileDensity=1.3;bodySkin.userData.pileLength=1.35;
  bodySkin.userData.pileMask=p=>p.z>0&&((p.x/.070)**2+((p.y-.127)/.071)**2<1||(p.z>.035&&((Math.abs(p.x)-.059)/.031)**2+(((p.y-.028)*.82+(p.z-.060)*.57)/.028)**2<1));
  softClothPatch(root,bodySdf,0xfff5dc,0xb68144,0,.127,.068,.068);
  for(const s of [-1,1]) {
    const soleSurface=(x,y,lift)=>{
      const dy=y-.028,py=.028+dy*.82,pz=.060+dy*.57;
      let inside=0,outside=.080;
      for(let i=0;i<20;i++) {
        const distance=(inside+outside)/2;
        if(bodySdf(x,py-distance*.57,pz+distance*.82)<=0)inside=distance;else outside=distance;
      }
      const distance=(inside+outside)/2+lift*.65;
      return [x,py-distance*.57,pz+distance*.82];
    };
    softClothPatch(root,bodySdf,0xe7bb35,0xb68144,s*.059,.028,.026,.023,soleSurface);
  }
  ball(root,brown,[0,.088,-.082],[.025,.024,.020]);
  // The holiday colour is confined to a narrow, soft scarf below the face.
  const scarf=knittedFabric(variant.accCol??0xa33e35),collarGeometry=new THREE.TorusGeometry(.082,.009,16,64);
  const collarUv=collarGeometry.attributes.uv;
  for(let i=0;i<collarUv.count;i++)collarUv.setXY(i,collarUv.getX(i)*Math.PI*2*.082/.016,collarUv.getY(i)*Math.PI*2*.009/.016);
  const collar=mesh(root,collarGeometry,scarf,[0,.218,0],[Math.PI/2,0,0],[1,.92,1]);
  collar.castShadow=true;
  const ribbonPosition=[],ribbonUv=[],ribbonIndex=[];
  const rows=24,cols=8,layerSize=(rows+1)*(cols+1);
  for(const layer of [1,-1])for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++) {
    const t=row/rows,u=col/cols-.5,cy=.217-.066*t+.0025*(u*2)**4*t**8;
    const cx=.087+.006*Math.sin(t*2.6)-.010*t*t,px=cx+u*.026*(1-.10*THREE.MathUtils.smoothstep(t,.75,1));
    const z=Math.max(front(bodySdf,px,cy),.025*(1-t))+.004+.003*t*t+.0012*Math.sin(t*Math.PI*2+u*2)+.0012*Math.cos(u*5);
    ribbonPosition.push(px,cy,z+layer*.00075);ribbonUv.push(px/.016,cy/.016);
  }
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++) {
    const i=row*(cols+1)+col,j=i+layerSize;
    ribbonIndex.push(i,i+cols+1,i+1,i+1,i+cols+1,i+cols+2,j,j+1,j+cols+1,j+1,j+cols+2,j+cols+1);
  }
  const perimeter=[];
  for(let col=0;col<=cols;col++)perimeter.push(col);
  for(let row=1;row<=rows;row++)perimeter.push(row*(cols+1)+cols);
  for(let col=cols-1;col>=0;col--)perimeter.push(rows*(cols+1)+col);
  for(let row=rows-1;row>0;row--)perimeter.push(row*(cols+1));
  for(let i=0;i<perimeter.length;i++) {
    const a=perimeter[i],b=perimeter[(i+1)%perimeter.length];
    ribbonIndex.push(a,b,a+layerSize,b,b+layerSize,a+layerSize);
  }
  const ribbonGeometry=new THREE.BufferGeometry();ribbonGeometry.setAttribute('position',new THREE.Float32BufferAttribute(ribbonPosition,3));ribbonGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(ribbonUv,2));ribbonGeometry.setIndex(ribbonIndex);ribbonGeometry.computeVertexNormals();
  mesh(root,ribbonGeometry,scarf);
  return head;
}

function snowyOwl(root,toy) {
  // A wide stuffed head flows into a compact belly. The shallow facial disc is
  // part of this one cloth surface, with short face nap and longer white edging.
  const bodySdf=(x,y,z)=>{
    let d=superEllipsoid(x,y-.110,z,.146,.110,.108,2.18);
    d=smoothMin(d,ellipsoid(x,y+.059,z-.001,.137,.133,.106),.034);
    const r=owlFaceRadius(x,y);
    const disc=.0028*(1-THREE.MathUtils.smoothstep(r,.65,1.10));
    const rim=.00345*Math.exp(-(((r-.98)/.22)**2));
    const sockets=.0054*Math.exp(-(((Math.abs(x)-.052)/.027)**2+((y-.105)/.030)**2));
    const brow=.0025*Math.exp(-(((Math.abs(x)-.035)/.040)**2+((y-.141)/.020)**2));
    return d+(disc+sockets-rim-brow)*THREE.MathUtils.smoothstep(z,.035,.080);
  };
  const head=group(root,[0,.204,0]);toy.head=head;
  const skinGeometry=sculpt('snowy-owl-five-pass-r5-refine',bodySdf,[0,.010,0],.47,88);
  if(!skinGeometry.hasAttribute('color')) {
    const p=skinGeometry.attributes.position,colors=new Float32Array(p.count*3),color=new THREE.Color();
    for(let i=0;i<p.count;i++)owlDye(p.getX(i),p.getY(i),p.getZ(i),color).toArray(colors,i*3);
    skinGeometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  }
  const skin=mesh(head,skinGeometry,owlCloth('owl-continuous-cloth-r5',0xffffff,true));
  owlPlumage(skin,{count:22000,length:.0085,face:true,mask:owlMarkingMask});
  owlEmbroidery(head,bodySdf,owlFeatherSpots);
  const faceSurface=(x,y)=>front(bodySdf,x,y);
  for(const side of [-1,1])owlEye(head,bodySdf,side*.052,.105,.026,faceSurface);

  const bz=faceSurface(0,.071),beakSdf=(x,y,z)=>{
    const t=THREE.MathUtils.clamp((.089-y)/.036,0,1),width=.0095*(1-t*.50);
    return superEllipsoid(x,y-.071,z-(bz+.0005+Math.sin(t*Math.PI)*.004-.0025*t*t),width,.018,.007,1.85);
  };
  mesh(head,sculpt('owl-beak-five-pass-r5',beakSdf,[0,.071,bz+.004],.064,32),fabric(0x35372f,true)).castShadow=false;
  const ivory=owlCloth('owl-wing-cloth',0xf3f0e5);
  for(const side of [-1,1]) {
    const wingRoot=group(head,[side*.130,-.033,-.005]);wingRoot.rotation.set(-.09,-side*.25,side*.12);
    const wingSdf=(x,y,z)=>{
      const rootBlend=THREE.MathUtils.smoothstep(y,.012,.070),xx=x+side*.015*rootBlend;
      let d=ellipsoid(xx,y,z,.044,.075,.037+.004*rootBlend);
      for(let i=0;i<3;i++)d=smoothMin(d,ellipsoid(xx-(i-1)*.013,y+.034+i*.007,z-.025,.016,.040-i*.003,.017),.009);
      return d;
    };
    const geometry=sculpt(`owl-wing-five-pass-r2:${side}`,wingSdf,[0,-.007,0],.20,48);
    const wing=mesh(wingRoot,geometry,ivory);
    owlPlumage(wing,{count:2600,length:.0085,dye:(x,y,z,color)=>color.set(0xf3f0e5),seed:3902+(side+1)*113});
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

// Shared sculpting kit, so the original gift designs in legacy-plush.js use
// the same implicit surfaces, projected embroidery and combed pile.
export const plushKit={sculpt,front,fabric,knittedFabric,smoothMin,ellipsoid,superEllipsoid,mesh,group,ovalPatch,stitchLine,plushSeam,softClothPatch,addShortPile,batch,materialCache};
