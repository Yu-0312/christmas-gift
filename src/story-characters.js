import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

// Soft keepsake dolls. Both figures stand on y = 0 and face +Z; their dimensions
// stay compatible with the planet's existing placement, camera and quest targets.
const sphere = new THREE.SphereGeometry(1,36,26);
const Y = new THREE.Vector3(0,1,0);
const fabricPixels = new Uint8Array(64*64*4);
for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const i=(y*64+x)*4;
  fabricPixels[i]=128+Math.round(Math.sin(x*Math.PI*.5)*2);
  fabricPixels[i+1]=128+Math.round(Math.sin(y*Math.PI*.5)*2);
  fabricPixels[i+2]=255;fabricPixels[i+3]=255;
}
const fabricNormal=new THREE.DataTexture(fabricPixels,64,64,THREE.RGBAFormat);
fabricNormal.wrapS=fabricNormal.wrapT=THREE.RepeatWrapping;fabricNormal.repeat.set(12,12);fabricNormal.needsUpdate=true;
// Low-contrast woven colour, deterministic and shared by the jacket and scarf.
// It contains no random speckles that could read as dirt on the light fabric.
const wovenPixels=new Uint8Array(128*128*4);
for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  const i=(y*128+x)*4,v=245+Math.round(6*Math.sin(x*Math.PI/4)*Math.sin(y*Math.PI/4)+4*Math.cos((x+y)*Math.PI/8));
  wovenPixels[i]=wovenPixels[i+1]=wovenPixels[i+2]=v;wovenPixels[i+3]=255;
}
const wovenMap=new THREE.DataTexture(wovenPixels,128,128);wovenMap.colorSpace=THREE.SRGBColorSpace;
wovenMap.wrapS=wovenMap.wrapT=THREE.RepeatWrapping;wovenMap.repeat.set(4,4);wovenMap.magFilter=THREE.LinearFilter;wovenMap.minFilter=THREE.LinearMipmapLinearFilter;wovenMap.generateMipmaps=true;wovenMap.needsUpdate=true;
const plush=(color,extra={})=>new THREE.MeshPhysicalMaterial({color,roughness:.96,metalness:0,sheen:.68,sheenColor:new THREE.Color(color).lerp(new THREE.Color(0xffffff),.16),sheenRoughness:.92,specularIntensity:.12,normalMap:fabricNormal,normalScale:new THREE.Vector2(.14,.14),...extra});
const thread=color=>new THREE.MeshStandardMaterial({color,roughness:1,metalness:0});
function add(g,geo,mat,p=[0,0,0],s=[1,1,1]){const m=new THREE.Mesh(geo,mat);m.position.set(...p);m.scale.set(...s);g.add(m);return m;}
function ball(g,mat,p,s){return add(g,sphere,mat,p,s);}
function stitch(g,mat,points,r=.0025){
  // Long garment hems already have dense control points. Keep facial embroidery
  // unchanged, but avoid multiplying those smooth hems into hundreds of spans.
  const segments=points.length>10?Math.min(96,points.length*3):Math.max(12,points.length*6);
  return add(g,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),segments,r,6),mat);
}
// A rounded fabric panel is fitted to the garment underneath; its bevel adds
// a soft fold without a floating flat triangle or a hard plastic edge.
function clothPanel(g,mat,outline,surface){
  const shape=new THREE.Shape(),points=outline.map(p=>new THREE.Vector2(...p));
  const first=points[points.length-1].clone().add(points[0]).multiplyScalar(.5);shape.moveTo(first.x,first.y);
  points.forEach((p,i)=>{const next=points[(i+1)%points.length],mid=p.clone().add(next).multiplyScalar(.5);shape.quadraticCurveTo(p.x,p.y,mid.x,mid.y);});shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:.004,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:3,steps:1,curveSegments:8}),pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setZ(i,surface(pos.getX(i),pos.getY(i))[2]+pos.getZ(i)+.001);
  geo.computeVertexNormals();return add(g,geo,mat);
}
function finish(g){
  g.updateMatrixWorld(true);const batches=new Map();
  g.traverse(o=>{if(!o.isMesh)return;let geo=o.geometry.clone();geo.applyMatrix4(o.matrixWorld);if(geo.index)geo=geo.toNonIndexed();if(!geo.attributes.uv)geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*2),2));const a=batches.get(o.material)||[];a.push(geo);batches.set(o.material,a);});
  g.clear();for(const[mat,geos]of batches){const m=add(g,mergeGeometries(geos,false),mat);m.castShadow=true;m.receiveShadow=false;geos.forEach(x=>x.dispose());}
  const floor=new THREE.Box3().setFromObject(g).min.y;if(Math.abs(floor)>1e-6)g.children.forEach(m=>m.geometry.translate(0,-floor,0));return g;
}
// Actual short pile at the silhouette, rather than a noisy bump-map imitation.
// Sample the finished surfaces by area so seams stay smooth and the pile follows
// the same colours and soft normals as the fabric underneath. Each bent, tapered
// blade uses only three triangles; the two dolls add 72,000 triangles in total.
function addShortPile(g,materials,{count=12000,seed=7,length=.007,exclude=()=>false}={}){
  let state=seed>>>0;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const triangles=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),ab=new THREE.Vector3(),ac=new THREE.Vector3();let area=0;
  for(const mesh of g.children){
    if(!mesh.isMesh||!materials.has(mesh.material))continue;
    const geo=mesh.geometry,p=geo.attributes.position;
    for(let i=0;i<p.count;i+=3){
      a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);
      const size=ab.subVectors(b,a).cross(ac.subVectors(c,a)).length()*.5;
      if(size<1e-10)continue;area+=size;triangles.push({mesh,i,end:area});
    }
  }
  const positions=[],normals=[],colors=[],point=new THREE.Vector3(),normal=new THREE.Vector3(),tangent=new THREE.Vector3(),side=new THREE.Vector3(),bend=new THREE.Vector3(),mid=new THREE.Vector3(),tip=new THREE.Vector3(),colour=new THREE.Color();
  const write=(p,n,col,light=0)=>{positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);colors.push(col.r+(1-col.r)*light,col.g+(1-col.g)*light,col.b+(1-col.b)*light);};
  let made=0;
  for(let attempt=0;made<count&&attempt<count*3;attempt++){
    const at=random()*area;let lo=0,hi=triangles.length-1;
    while(lo<hi){const j=(lo+hi)>>1;if(at>triangles[j].end)lo=j+1;else hi=j;}
    const {mesh,i}=triangles[lo],geo=mesh.geometry,p=geo.attributes.position,n=geo.attributes.normal,vc=geo.attributes.color;
    const root=Math.sqrt(random()),u=1-root,v=root*(1-random()),w=1-u-v;
    point.set(p.getX(i)*u+p.getX(i+1)*v+p.getX(i+2)*w,p.getY(i)*u+p.getY(i+1)*v+p.getY(i+2)*w,p.getZ(i)*u+p.getZ(i+1)*v+p.getZ(i+2)*w);
    if(point.y<.016||exclude(point))continue;
    normal.set(n.getX(i)*u+n.getX(i+1)*v+n.getX(i+2)*w,n.getY(i)*u+n.getY(i+1)*v+n.getY(i+2)*w,n.getZ(i)*u+n.getZ(i+1)*v+n.getZ(i+2)*w).normalize();
    colour.copy(mesh.material.color);if(vc)colour.multiply(new THREE.Color(vc.getX(i)*u+vc.getX(i+1)*v+vc.getX(i+2)*w,vc.getY(i)*u+vc.getY(i+1)*v+vc.getY(i+2)*w,vc.getZ(i)*u+vc.getZ(i+1)*v+vc.getZ(i+2)*w));
    tangent.crossVectors(normal,Math.abs(normal.y)<.92?Y:new THREE.Vector3(1,0,0)).normalize();side.crossVectors(normal,tangent);
    const angle=random()*Math.PI*2;
    bend.copy(tangent).multiplyScalar(Math.cos(angle)).addScaledVector(side,Math.sin(angle));
    side.crossVectors(normal,bend).normalize();
    const height=length*(.72+random()*.50),width=height*(.055+random()*.025);
    point.addScaledVector(normal,-.00018);mid.copy(point).addScaledVector(normal,height*.58).addScaledVector(bend,height*.12);tip.copy(point).addScaledVector(normal,height).addScaledVector(bend,height*.32);
    const left=point.clone().addScaledVector(side,-width),right=point.clone().addScaledVector(side,width),ml=mid.clone().addScaledVector(side,-width*.58),mr=mid.clone().addScaledVector(side,width*.58);
    write(left,normal,colour);write(right,normal,colour);write(mr,normal,colour,.018);
    write(left,normal,colour);write(mr,normal,colour,.018);write(ml,normal,colour,.018);
    write(ml,normal,colour,.018);write(mr,normal,colour,.018);write(tip,normal,colour,.038);made++;
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeBoundingSphere();
  const mat=plush(0xffffff,{vertexColors:true,normalMap:null,side:THREE.DoubleSide,sheen:.85,sheenColor:new THREE.Color(0xffffff),sheenRoughness:1,specularIntensity:.04});
  // A ribbon represents a round fiber. Both faces share the underlying cloth's
  // outward normal, preventing alternating black backfaces in the soft pile.
  mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''));};
  mat.customProgramCacheKey=()=> 'soft-pile-outward-normal-v1';mat.forceSinglePass=true;
  const pile=add(g,geo,mat);pile.name='short-plush-pile';pile.castShadow=false;pile.receiveShadow=false;pile.userData.fibers=made;g.userData.pileTriangles=made*3;
  return g;
}
function curvedRibbon(g,mat,points,width,hemMat){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),p=[],uv=[],idx=[];
  for(let i=0;i<=32;i++){const t=i/32,c=curve.getPoint(t);for(let j=0;j<=6;j++){const u=j/6-.5;p.push(c.x,c.y+u*width,c.z+Math.sin(u*Math.PI)*.010+Math.sin(t*9)*.006);uv.push(t,j/6);if(i<32&&j<6){const a=i*7+j;idx.push(a,a+7,a+1,a+1,a+7,a+8);}}}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(g,geo,mat);
  if(hemMat)for(const side of[-1,1]){
    const hem=[];for(let i=0;i<=32;i++){const t=i/32,c=curve.getPoint(t),u=side*(.5-.004/width);hem.push([c.x,c.y+u*width,c.z+Math.sin(u*Math.PI)*.010+Math.sin(t*9)*.006+.0012]);}
    stitch(g,hemMat,hem,.00115);
  }
}
// A shallow satin-stitched eye follows the stuffed cheek instead of sitting on
// it like a hard bead. Every ring is projected onto the same face surface.
function embroideredEye(g,mat,face,cx,cy,rx,ry,lean=0){
  const p=[],uv=[],idx=[],rings=5,steps=32;
  for(let r=0;r<=rings;r++)for(let i=0;i<=steps;i++){
    const a=i/steps*Math.PI*2,t=r/rings,x=Math.cos(a)*rx*t,y=Math.sin(a)*ry*t;
    p.push(...face(cx+x+lean*y,cy+y,.0012+.0015*(1-t*t)));uv.push(.5+x/rx*.5,.5+y/ry*.5);
    if(r<rings&&i<steps){const k=r*(steps+1)+i;idx.push(k,k+steps+1,k+1,k+1,k+steps+1,k+steps+2);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(g,geo,mat);
}
// Soft, closed hair locks have rounded cross-sections and taper into the cap.
// The silhouette remains fabric-like, with no hard wedges or floating fringe.
function paddedLock(g,mat,points,width,depth=.013,roundness=.67){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),rows=22,sides=14,p=[],uv=[],idx=[];
  const tangent=new THREE.Vector3(),across=new THREE.Vector3(),out=new THREE.Vector3(),zAxis=new THREE.Vector3(0,0,1);
  for(let i=0;i<=rows;i++){
    const t=i/rows,c=curve.getPoint(t),taper=Math.pow(Math.sin(Math.PI*t),roundness);
    tangent.copy(curve.getTangent(t));across.crossVectors(tangent,zAxis).normalize();out.crossVectors(across,tangent).normalize();
    for(let j=0;j<=sides;j++){
      const a=j/sides*Math.PI*2,point=c.clone().addScaledVector(across,Math.cos(a)*(.0008+width*taper)).addScaledVector(out,Math.sin(a)*(.0008+depth*taper));
      p.push(point.x,point.y,point.z);uv.push(j/sides,t);
      if(i<rows&&j<sides){const k=i*(sides+1)+j;idx.push(k,k+sides+1,k+1,k+1,k+sides+1,k+sides+2);}
    }
  }
  for(const end of[0,1]){
    const c=curve.getPoint(end),center=p.length/3,offset=end*rows*(sides+1);p.push(c.x,c.y,c.z);uv.push(.5,end);
    for(let j=0;j<sides;j++)end?idx.push(center,offset+j+1,offset+j):idx.push(center,offset+j,offset+j+1);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(g,geo,mat);
}
// Broad padded felt clumps: a closed leaf with a low soft ridge, not hair strands.
function feltLeaf(g,mat,points,width,depth=.006,surface){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),rows=18,cols=8,p=[],uv=[],idx=[];
  for(let face=0;face<2;face++)for(let i=0;i<=rows;i++){
    const t=i/rows,c=curve.getPoint(t),w=.0015+width*Math.pow(Math.sin(Math.PI*t),.62);
    for(let j=0;j<=cols;j++){const u=j/cols*2-1,x=c.x+u*w,h=face===0?.0012+depth*(1-u*u)*Math.sin(Math.PI*t):-.0007;p.push(x,c.y,(surface?surface(x,c.y):c.z)+h);uv.push(j/cols,t);if(i<rows&&j<cols){const a=face*(rows+1)*(cols+1)+i*(cols+1)+j;face===0?idx.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1):idx.push(a,a+cols+1,a+1,a+1,a+cols+1,a+cols+2);}}
  }
  const off=(rows+1)*(cols+1);for(let i=0;i<rows;i++)for(const j of[0,cols]){const a=i*(cols+1)+j,b=a+cols+1;j===0?idx.push(a,b,a+off,b,b+off,a+off):idx.push(a,a+off,b,b,a+off,b+off);}
  // Close both narrow ends too; the lining is a thin padded applique, not an
  // open sheet whose reverse side can disappear from a three-quarter view.
  for(const end of[0,rows])for(let j=0;j<cols;j++){const a=end*(cols+1)+j;end===0?idx.push(a,a+off,a+1,a+1,a+off,a+off+1):idx.push(a,a+1,a+off,a+1,a+off+1,a+off);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(g,geo,mat);
}
function capsuleDistance(px,py,pz,c){
  const[a,b,ra,rb]=c,vx=b[0]-a[0],vy=b[1]-a[1],vz=b[2]-a[2],wx=px-a[0],wy=py-a[1],wz=pz-a[2],t=Math.max(0,Math.min(1,(wx*vx+wy*vy+wz*vz)/(vx*vx+vy*vy+vz*vz)));
  return Math.sqrt((wx-vx*t)**2+(wy-vy*t)**2+(wz-vz*t)**2)-(ra+(rb-ra)*t);
}
const sculptCache=new Map();
function sculpt(key,ellipsoids,capsules,bounds,paint,resolution=76){
  if(sculptCache.has(key))return sculptCache.get(key);
  const N=resolution,min=new THREE.Vector3(...bounds[0]),max=new THREE.Vector3(...bounds[1]),span=max.clone().sub(min),center=min.clone().add(max).multiplyScalar(.5),mc=new MarchingCubes(N,thread(0xffffff),false,false,60000);mc.isolation=0;
  const smooth=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;};
  for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const px=min.x+x/N*span.x,py=min.y+y/N*span.y,pz=min.z+z/N*span.z;let d=10;
    for(const[cx,cy,cz,rx,ry,rz]of ellipsoids){const qx=px-cx,qy=py-cy,qz=pz-cz,k0=Math.sqrt((qx/rx)**2+(qy/ry)**2+(qz/rz)**2),k1=Math.sqrt((qx/(rx*rx))**2+(qy/(ry*ry))**2+(qz/(rz*rz))**2),ed=k1>1e-8?k0*(k0-1)/k1:-Math.min(rx,ry,rz);d=smooth(d,ed,.029);}
    for(const c of capsules)d=smooth(d,capsuleDistance(px,py,pz,c),.027);
    mc.field[(z*N+y)*N+x]=-d;
  }
  mc.update();const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(mc.positionArray.slice(0,mc.count*3),3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(mc.normalArray.slice(0,mc.count*3),3));geo.scale(span.x*.5,span.y*.5,span.z*.5);geo.translate(center.x,center.y,center.z);
  const pos=geo.attributes.position,uv=[],colors=[];
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);uv.push(x*2+.5,y);if(paint){const c=paint(x,y,z);colors.push(c.r,c.g,c.b);}}
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));if(paint)geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));mc.geometry.dispose();sculptCache.set(key,geo);return geo;
}
function seamArc(g,mat,center,radii,start,end,steps=22){
  const points=[];for(let i=0;i<=steps;i++){const a=start+(end-start)*i/steps;points.push([center[0]+Math.sin(a)*radii[0],center[1]+Math.cos(a)*radii[1],center[2]]);}return stitch(g,mat,points,.0017);
}

export function createPrince(){
  const g=new THREE.Group();g.name='little-prince';
  const skin=plush(0xf1d7b6),green=plush(0x6c8855),lightGreen=plush(0x91a772),gold=plush(0xe3bd58),hair=plush(0xdbb359),hairLight=plush(0xe6c575),boot=plush(0x8b7156),cream=plush(0xf1dec0),dark=thread(0x342b27),seam=thread(0xab936c),greenThread=thread(0x526d43),yellowThread=thread(0xcaa24a),browThread=thread(0xa98a55),smileThread=thread(0x805c4b),hemThread=thread(0xd2ad53);
  green.name='prince-coat-hem';greenThread.name='prince-garment-stitch';dark.name='prince-embroidery';
  green.map=lightGreen.map=gold.map=wovenMap;
  hair.name='prince-felt-hair';
  const garment=plush(0xffffff,{vertexColors:true,map:wovenMap,sheenColor:green.sheenColor.clone()});
  garment.name='prince-jacket-and-trousers';
  const jacketColor=green.color.clone(),trouserColor=new THREE.Color(0x596b53),garmentColor=new THREE.Color();
  // Rounded one-piece stuffed suit: short limbs and a compact huggable body.
  const body=sculpt('plush-prince-body-r1',[[0,.660,0,.195,.268,.135]],
    [[[-.148,.815,0],[-.245,.545,.045],.067,.055],[[.148,.815,0],[.245,.545,.045],.067,.055],[[-.087,.433,0],[-.105,.173,.022],.072,.059],[[.087,.433,0],[.105,.173,.022],.072,.059]],
    [[-.32,.105,-.175],[.32,.95,.18]]);
  const dressedBody=body.clone(),bodyColors=[];
  for(let i=0;i<dressedBody.attributes.position.count;i++){
    const y=dressedBody.attributes.position.getY(i),jacket=THREE.MathUtils.smoothstep(y,.418,.470);
    garmentColor.copy(trouserColor).lerp(jacketColor,jacket).toArray(bodyColors,i*3);
  }
  dressedBody.setAttribute('color',new THREE.Float32BufferAttribute(bodyColors,3));const bodyMesh=add(g,dressedBody,garment);
  // A lightly flared, stuffed jacket hem gives the prince a readable little
  // coat instead of a straight all-in-one suit. Its closed rolled edge and
  // centre-front notch remain soft; the shorter visible trousers still meet
  // the same shoes, so the feet and overall height do not move.
  // Lathe profiles traverse the outer wall upwards so its normals face out.
  // Closing the hidden upper roll also makes the coat a complete fabric shell.
  const coatProfile=[[.149,.665],[.176,.602],[.198,.514],[.211,.444],[.208,.424],[.196,.419],[.188,.439],[.176,.511],[.146,.602],[.141,.665],[.149,.665]].reverse().map(p=>new THREE.Vector2(...p));
  const coatGeo=new THREE.LatheGeometry(coatProfile,64),coatPos=coatGeo.attributes.position;
  for(let i=0;i<coatPos.count;i++){
    const x=coatPos.getX(i),y=coatPos.getY(i),z=coatPos.getZ(i);
    const notch=Math.exp(-((x/.037)**2))*THREE.MathUtils.smoothstep(z,.06,.18)*(1-THREE.MathUtils.smoothstep(y,.44,.57))*.033;
    coatPos.setXYZ(i,x,y+notch,z*.70);
  }
  coatGeo.computeVertexNormals();const coatMesh=add(g,coatGeo,green);
  const bootGeo=sculpt('prince-boot-r2',[[0,.078,.060,.079,.078,.107],[0,.142,.020,.060,.064,.064]],[],[[-.09,-.008,-.08],[.09,.22,.18]],undefined,42);
  const cuffProfile=[[.051,-.022],[.060,-.018],[.062,-.008],[.062,.010],[.059,.021],[.052,.022],[.050,.012],[.050,-.011],[.051,-.022]].map(p=>new THREE.Vector2(...p));
  for(const side of[-1,1]){
    add(g,bootGeo,boot,[side*.105,0,0]);
    stitch(g,seam,[[side*.105-.055,.047,.125],[side*.105-.025,.035,.153],[side*.105+.025,.035,.153],[side*.105+.055,.047,.125]],.002);
    const cuff=add(g,new THREE.LatheGeometry(cuffProfile,32),lightGreen,[side*.245,.547,.045]);cuff.rotation.z=side*.30;
    const cuffSeam=add(cuff,new THREE.TorusGeometry(.061,.0012,6,32),greenThread,[0,-.010,0]);cuffSeam.rotation.x=Math.PI/2;
    const mitten=sculpt(`prince-mitten-r2-${side}`,[[0,0,0,.053,.065,.049],[-side*.035,.017,.029,.027,.034,.027]],[],[[-.083,-.072,-.056],[.083,.073,.068]],undefined,38);
    add(g,mitten,skin,[side*.252,.489,.051]);
  }
  ball(g,skin,[0,.942,0],[.076,.072,.070]);
  // The authored cloth face keeps quiet embroidery and a little fullness below
  // the eyes, rather than adding rigid facial pieces.
  const headGeo=new THREE.SphereGeometry(1,64,46),hp=headGeo.attributes.position,colors=[],base=new THREE.Color(0xf1d7b6),pink=new THREE.Color(0xe4a698),c=new THREE.Color();
  const headProfile=y=>({x:.244*(1+.035*Math.exp(-(((y+.24)/.38)**2))-.055*Math.max(0,-y)**2),z:.216*(1+.025*Math.exp(-(((y+.20)/.42)**2)))});
  for(let i=0;i<hp.count;i++){
    const x=hp.getX(i),y=hp.getY(i),z=hp.getZ(i),profile=headProfile(y),blush=Math.exp(-(((Math.abs(x)-.50)/.25)**2+((y+.19)/.20)**2))*Math.max(0,z);
    hp.setXYZ(i,x*profile.x,y*.231,z*profile.z);c.copy(base).lerp(pink,blush*.30);colors.push(c.r,c.g,c.b);
  }headGeo.computeVertexNormals();headGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));add(g,headGeo,plush(0xffffff,{vertexColors:true}),[0,1.151,0]);
  for(const side of[-1,1])ball(g,skin,[side*.237,1.142,-.002],[.035,.045,.031]);
  const face=(x,y,lift=.0025)=>{const yn=(y-1.151)/.231,profile=headProfile(yn);return[x,y,profile.z*Math.sqrt(Math.max(0,1-(x/profile.x)**2-yn*yn))+lift];};
  for(const side of[-1,1]){
    const x=side*.079,ey=1.159+(side<0?.001:0);
    embroideredEye(g,dark,face,x,ey,.0135,.017,side*.07);
    // Tiny upper curves and warm, almost tone-on-tone brows carry the expression.
    stitch(g,dark,[face(x-.010,ey+.011,.002),face(x,ey+.016,.003),face(x+.010,ey+.011,.002)],.00115);
    const by=1.198+(side<0?.003:0);
    stitch(g,browThread,[face(x-.022,by-.003,.002),face(x-.008,by+.003,.002),face(x+.009,by+.004,.002),face(x+.021,by,.002)],.0018);
  }
  // A small stuffed nose and a shallow, slightly uneven stitched smile.
  ball(g,skin,face(.001,1.124,-.001),[.011,.010,.011]);
  stitch(g,smileThread,[face(-.029,1.096),face(-.014,1.088),face(.002,1.087),face(.018,1.091),face(.031,1.100)],.0022);
  // A continuous scalloped hairline backs every fringe. The broad locks are
  // shallow overlapping felt, embedded into the cap at both ends, so adjacent
  // pieces no longer read as separate blocks with pointed gaps.
  const hairRX=.253,hairRY=.244,hairRZ=.229,hairCY=1.155,hairCZ=-.003;
  const capGeo=new THREE.SphereGeometry(1,96,36,0,Math.PI*2,0,Math.PI*.62),cp=capGeo.attributes.position;
  for(let i=0;i<cp.count;i++){
    const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i),phi=Math.atan2(z,x),front=Math.max(0,Math.sin(phi));
    const end=1.91-.65*front*front+front*front*(.045*Math.sin(phi*5+.2)+.025*Math.sin(phi*3-1.1));
    const theta=Math.acos(Math.min(1,Math.max(-1,y)))/(Math.PI*.62)*end;
    const ridge=.0035*Math.pow(Math.max(0,Math.cos(phi*7+theta*1.2)),6)*Math.sin(theta)**2;
    cp.setXYZ(i,Math.cos(phi)*Math.sin(theta)*(hairRX+ridge),Math.cos(theta)*(hairRY+ridge),Math.sin(phi)*Math.sin(theta)*(hairRZ+ridge));
  }capGeo.computeVertexNormals();add(g,capGeo,hair,[0,hairCY,hairCZ]);
  // Roll the open edge inwards, while keeping its visible rim outside the face.
  // This replaces the coincident cap/skin triangles that produced a jagged edge.
  const hairline=[];
  for(let i=0;i<=96;i++){
    const vertex=36*(96+1)+i;
    hairline.push(new THREE.Vector3(cp.getX(vertex),cp.getY(vertex)+hairCY,cp.getZ(vertex)+hairCZ));
  }
  const hairlineCurve=new THREE.CatmullRomCurve3(hairline.slice(0,-1),true,'centripetal');
  add(g,new THREE.TubeGeometry(hairlineCurve,192,.0022,6,true),hair);
  const locks=[
    [[[-.178,1.308,.080],[-.196,1.274,.116],[-.196,1.222,.133],[-.181,1.191,.137]],.030,hair],
    [[[-.121,1.353,.078],[-.142,1.316,.140],[-.133,1.259,.183],[-.105,1.219,.194]],.037,hairLight],
    [[[-.050,1.382,.040],[-.076,1.346,.126],[-.064,1.281,.203],[-.028,1.238,.213]],.039,hair],
    [[[.022,1.385,.044],[.013,1.353,.132],[.032,1.304,.193],[.070,1.259,.205]],.037,hairLight],
    [[[.092,1.363,.055],[.096,1.326,.125],[.123,1.277,.172],[.161,1.239,.166]],.034,hair],
    [[[.163,1.318,.061],[.190,1.285,.103],[.202,1.235,.115],[.196,1.204,.120]],.027,hairLight],
  ];
  for(const[points,width]of locks){
    const fitted=points.map(([x,y],i)=>[x,y,hairRZ*Math.sqrt(Math.max(0,1-(x/hairRX)**2-((y-hairCY)/hairRY)**2))+hairCZ+(i===0||i===points.length-1?-.003:.001)]);
    paddedLock(g,hair,fitted,width*1.10,.006);
  }
  // Just two soft fringes cross the hairline. Their rounded tips interrupt the
  // cap's neat arc without adding another row of leaves above the forehead.
  for(const[points,width]of[
    [[[-.115,1.300],[-.099,1.265],[-.062,1.233],[-.067,1.208]],.023],
    [[[.067,1.318],[.101,1.276],[.115,1.244],[.103,1.218]],.021],
  ]){
    const fitted=points.map(([x,y],i)=>[x,y,hairRZ*Math.sqrt(Math.max(0,1-(x/hairRX)**2-((y-hairCY)/hairRY)**2))+hairCZ+(i===0?-.004:.003)]);
    paddedLock(g,hair,fitted,width,.007,.46);
  }
  // One swept tuft grows out of the cap; its broad middle overlaps the crown.
  paddedLock(g,hairLight,[[-.045,1.346,.092],[-.035,1.378,.067],[-.004,1.402,.040],[.035,1.408,.022]],.031,.014);
  paddedLock(g,hairLight,[[.155,1.287,-.125],[.198,1.295,-.124],[.226,1.281,-.084],[.239,1.260,-.044]],.019,.010);
  // A soft green jacket, stitched buttons and the unmistakable golden scarf.
  const jacketFace=(x,y,lift=.0025)=>[x,y,.135*Math.sqrt(Math.max(0,1-(x/.195)**2-((y-.667)/.255)**2))+lift];
  // Follow the actual sculpt and flared coat at their join: a single analytic
  // torso ellipse buried the lower embroidery underneath the outer hem.
  const garmentRay=new THREE.Raycaster(),forward=new THREE.Vector3(0,0,-1);
  const stitchedFace=(x,y,lift=.0025)=>{
    garmentRay.set(new THREE.Vector3(x,y,1),forward);
    const hit=garmentRay.intersectObjects([bodyMesh,coatMesh],false)[0];
    return hit?[x,y,hit.point.z+lift]:jacketFace(x,y,lift);
  };
  stitch(g,greenThread,Array.from({length:24},(_,i)=>stitchedFace(0,.861-i/23*.335)),.0018);
  for(const side of[-1,1]){
    clothPanel(g,lightGreen,[[side*.044,.914],[side*.103,.876],[side*.060,.824],[side*.018,.860]],jacketFace);
    stitch(g,greenThread,[stitchedFace(side*.066,.720),stitchedFace(side*.097,.712),stitchedFace(side*.125,.720)],.0015);
  }
  for(const y of[.819,.741,.663]){
    const p=jacketFace(.010,y,.004);ball(g,gold,p,[.013,.013,.004]);
    stitch(g,yellowThread,[[.006,y-.004,p[2]+.004],[.014,y+.004,p[2]+.004]],.0009);
    stitch(g,yellowThread,[[.006,y+.004,p[2]+.004],[.014,y-.004,p[2]+.004]],.0009);
  }
  const belt=add(g,new THREE.CylinderGeometry(.191,.194,.042,40,1,true),gold,[0,.618,0],[1,1,.70]);
  const scarfMat=plush(0xe6c15e,{side:THREE.DoubleSide,map:wovenMap});
  add(g,new THREE.CylinderGeometry(.096,.099,.066,40,1,true),scarfMat,[0,.944,0],[1,1,.86]);ball(g,scarfMat,[-.082,.937,.025],[.035,.039,.031]);
  for(const dy of[-.024,.024]){const hem=[];for(let i=0;i<=40;i++){const a=i/40*Math.PI*2,r=dy<0?.099:.097;hem.push([Math.sin(a)*r,.944+dy,Math.cos(a)*r*.86]);}stitch(g,hemThread,hem,.0012);}
  curvedRibbon(g,scarfMat,[[-.09,.949,-.014],[-.21,.985,-.045],[-.37,.983,-.056],[-.49,1.040,-.036],[-.60,1.028,-.005]],.092,hemThread);
  curvedRibbon(g,scarfMat,[[-.09,.924,-.008],[-.19,.913,-.049],[-.29,.957,-.070],[-.36,.944,-.074]],.057,hemThread);
  g.userData.height=1.446;g.userData.style='soft-plush';finish(g);return addShortPile(g,new Set([garment,green,lightGreen,gold,hair,hairLight,boot,scarfMat]),{seed:1605,length:.0075,exclude:p=>p.y>1.08&&p.y<1.27&&p.z>.08});
}

function softEar(g,mat,inner,side){
  const ear=new THREE.Group();ear.position.set(side*.123,.598,.102);ear.rotation.z=-side*.20;g.add(ear);
  const rings=[[0,.056,.032],[.037,.050,.029],[.091,.032,.023],[.137,.014,.013],[.156,.004,.004],[.160,0,0]],p=[],uv=[],idx=[],n=32;
  for(let r=0;r<rings.length;r++)for(let i=0;i<=n;i++){
    const a=i/n*Math.PI*2,[y,rx,rz]=rings[r];p.push(Math.sin(a)*rx,y,Math.cos(a)*rz-y*.12);uv.push(i/n,r/(rings.length-1));if(r<rings.length-1&&i<n){const k=r*(n+1)+i;idx.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(ear,geo,mat);
  const earFront=(x,y)=>{
    const i=Math.min(rings.length-2,Math.max(0,rings.findIndex((r,j)=>j<rings.length-1&&y<=rings[j+1][0]))),a=rings[i],b=rings[i+1],t=THREE.MathUtils.clamp((y-a[0])/(b[0]-a[0]),0,1);
    const rx=THREE.MathUtils.lerp(a[1],b[1],t),rz=THREE.MathUtils.lerp(a[2],b[2],t);
    return Math.sqrt(Math.max(0,1-(x/rx)**2))*rz-y*.12;
  };
  feltLeaf(ear,inner,[[0,.013,0],[0,.048,0],[0,.090,0],[0,.130,0]],.031,.0025,earFront);
}
function plushTailGeometry(){
  const points=[new THREE.Vector3(-.02,.273,-.223),new THREE.Vector3(-.14,.278,-.414),new THREE.Vector3(-.36,.224,-.49),new THREE.Vector3(-.49,.188,-.28)],curve=new THREE.CatmullRomCurve3(points),segments=48,sides=28,frames=curve.computeFrenetFrames(segments,false),p=[],uv=[],idx=[],colors=[],rust=new THREE.Color(0xc08045),ivory=new THREE.Color(0xf0dfbf);
  for(let i=0;i<=segments;i++){const t=i/segments,center=curve.getPoint(t),r=.017+.146*Math.pow(Math.sin(Math.PI*t),.62);for(let j=0;j<=sides;j++){const a=j/sides*Math.PI*2,off=frames.normals[i].clone().multiplyScalar(Math.cos(a)*r).addScaledVector(frames.binormals[i],Math.sin(a)*r*.92);p.push(center.x+off.x,center.y+off.y,center.z+off.z);uv.push(j/sides,t);const edge=.61+.018*Math.sin(a*5),c=t>edge?ivory:rust;colors.push(c.r,c.g,c.b);if(i<segments&&j<sides){const k=i*(sides+1)+j;idx.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1);}}}
  for(const end of[0,1]){
    const center=curve.getPoint(end),vertex=p.length/3,offset=end*segments*(sides+1),c=end?ivory:rust;
    p.push(center.x,center.y,center.z);uv.push(.5,end);colors.push(c.r,c.g,c.b);
    for(let j=0;j<sides;j++)end?idx.push(vertex,offset+j,offset+j+1):idx.push(vertex,offset+j+1,offset+j);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(idx);geo.computeVertexNormals();
  geo.userData.seamPoints=[.49,.57,.65,.73,.81].map(t=>{
    const point=curve.getPoint(t),tangent=curve.getTangent(t),up=Y.clone().addScaledVector(tangent,-Y.dot(tangent)).normalize();
    const frame=t*segments,i=Math.min(segments-1,Math.floor(frame)),normal=frames.normals[i].clone().lerp(frames.normals[i+1],frame-i);
    normal.addScaledVector(tangent,-normal.dot(tangent)).normalize();const binormal=new THREE.Vector3().crossVectors(tangent,normal);
    // Intersect the actual elliptical cross-section; a fixed .94 multiplier
    // left parts of the stitch buried as the tail's frame turned around.
    const radius=(.017+.146*Math.pow(Math.sin(Math.PI*t),.62))/Math.hypot(up.dot(normal),up.dot(binormal)/.92);
    return point.addScaledVector(up,radius+.001).toArray();
  });return geo;
}
export function createFox(){
  const g=new THREE.Group();g.name='little-fox';const rust=plush(0xc08045),inner=plush(0xefcfab),dark=thread(0x44352d),cream=plush(0xf0dfbf),seam=thread(0xc59e72);
  rust.name='fox-ear-shell';inner.name='fox-ear-lining';dark.name='fox-embroidery';
  const base=new THREE.Color(0xc08045),light=new THREE.Color(0xd49b62),ivory=new THREE.Color(0xf0dfbf),c=new THREE.Color();
  const paint=(x,y,z)=>{
    c.copy(base).lerp(light,.12);const cheek=Math.max(Math.exp(-(((x-.083)/.087)**2+((y-.444)/.080)**2)),Math.exp(-(((x+.083)/.087)**2+((y-.444)/.080)**2))),front=THREE.MathUtils.smoothstep(z,.185,.257),bib=(1-THREE.MathUtils.smoothstep(Math.abs(x),.085,.126))*THREE.MathUtils.smoothstep(z,.13,.192)*(1-THREE.MathUtils.smoothstep(y,.355,.41));
    const muzzle=THREE.MathUtils.smoothstep(z,.277,.307)*(1-THREE.MathUtils.smoothstep(y,.48,.51));c.lerp(ivory,Math.max(THREE.MathUtils.smoothstep(cheek,.20,.66)*front,bib,muzzle));if(y<.082)c.lerp(ivory,1-THREE.MathUtils.smoothstep(y,.053,.082));return c;
  };
  // Two smoothly joined cheek lobes give the face its fox-like breadth while
  // the small tapered muzzle stays soft, rather than becoming a dog mask.
  const body=sculpt('plush-fox-body-r1',[[0,.246,-.044,.151,.190,.206],[0,.393,.126,.122,.121,.111],[0,.496,.158,.174,.154,.149],[-.111,.458,.177,.091,.074,.106],[.111,.458,.177,.091,.074,.106],[0,.446,.279,.074,.054,.078],[0,.431,.338,.036,.029,.038]],
    [[[-.09,.258,.108],[-.096,.040,.153],.047,.044],[[.09,.258,.108],[.096,.040,.153],.047,.044],[[-.107,.205,-.154],[-.115,.045,-.098],.068,.049],[[.107,.205,-.154],[.115,.045,-.098],.068,.049]],
    [[-.232,-.020,-.286],[.232,.680,.398]],paint);
  add(g,body,plush(0xffffff,{vertexColors:true}));
  for(const side of[-1,1]){
    softEar(g,rust,inner,side);
    const x=side*.071,eye=ball(g,dark,[x,.523,.294],[.0145,.019,.0045]);eye.rotation.y=side*.25;
  }
  ball(g,dark,[0,.436,.375],[.018,.012,.006]);
  stitch(g,dark,[[-.016,.413,.365],[0,.408,.369],[.016,.413,.365]],.0022);
  const tailGeo=plushTailGeometry();add(g,tailGeo,plush(0xffffff,{vertexColors:true}));
  // Quiet seam marks on the tail and paws read as fabric, without noisy fur.
  stitch(g,seam,tailGeo.userData.seamPoints,.0018);
  g.userData.shoulderHeight=.39;g.userData.height=.75;g.userData.style='soft-plush';finish(g);
  // A tiny curious head tilt is smoothly distributed through the neck; the
  // embroidered face and ears move together, and all four paws stay planted.
  const pivot=new THREE.Vector3(0,.387,.148),point=new THREE.Vector3(),normal=new THREE.Vector3(),rotation=new THREE.Quaternion(),axis=new THREE.Vector3(0,0,1);
  for(const mesh of g.children){
    const p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal;
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i);const weight=THREE.MathUtils.smoothstep(point.y,.37,.49)*THREE.MathUtils.smoothstep(point.z,-.04,.08);
      if(weight===0)continue;rotation.setFromAxisAngle(axis,.055*weight);
      point.sub(pivot).applyQuaternion(rotation).add(pivot);p.setXYZ(i,point.x,point.y,point.z);
      normal.fromBufferAttribute(n,i).applyQuaternion(rotation);n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
  }
  const furMaterials=new Set(g.children.filter(m=>m.material.isMeshPhysicalMaterial).map(m=>m.material));
  return addShortPile(g,furMaterials,{seed:2209,length:.0085,exclude:p=>(p.z>.275&&Math.abs(Math.abs(p.x)-.071)<.025&&Math.abs(p.y-.527)<.031)||(p.z>.329&&Math.abs(p.x)<.035&&p.y>.398&&p.y<.471)});
}
