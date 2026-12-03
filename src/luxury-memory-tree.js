import * as THREE from 'three';
import { makeInteractive, interactives, rbox, starShape } from './util.js';

// An original, room-sized interpretation of a jewellery-and-photograph tree.
// All animation shares the game's renderer; no camera permission or CDN is used.
export function buildLuxuryMemoryTree({ photos = [], resolveAsset = path => path,
  onPhoto = () => {}, onModeChange = () => {}, loadTexture,
  reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false } = {}) {
  const group = new THREE.Group(); group.name = 'roof-christmas-tree';
  const resources = new Set(), registrations = [], pieces = [], photoFrames = [];
  let disposed = false, expanded = false, blend = 0, previousBlend = -1;
  let seed = 0x19dec025;
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const own = resource => { resources.add(resource); return resource; };
  const material = options => own(new THREE.MeshStandardMaterial(options));
  const gold = material({ color: 0xe4bb63, metalness: .86, roughness: .24, emissive: 0x573914, emissiveIntensity: .12 });
  const paleGold = material({ color: 0xf1dba4, metalness: .72, roughness: .19 });
  const green = material({ color: 0x164332, metalness: .28, roughness: .38 });
  const red = material({ color: 0x8f1828, metalness: .42, roughness: .23 });
  const baseMat = material({ color: 0x122d27, metalness: .36, roughness: .33 });
  const cream = material({ color: 0xece4d3, roughness: .85 });
  const glowMat = own(new THREE.MeshBasicMaterial({ color: 0xffd795, toneMapped: false }));
  const attach = (geometry, mat, parent = group, name = '') => {
    const object = new THREE.Mesh(own(geometry), mat);
    object.name = name; object.castShadow = false; object.receiveShadow = false;
    parent.add(object); return object;
  };
  const register = (object, label, callback, extra) => {
    makeInteractive(object, label, () => { if (!disposed) callback(); }, extra);
    registrations.push(object);
  };
  const noRaycast = () => {};

  // A shallow stepped plinth keeps the installation grounded and walkable.
  attach(new THREE.CylinderGeometry(.55, .61, .16, 48), baseMat, group, 'memory-tree-plinth').position.y = .08;
  attach(new THREE.CylinderGeometry(.51, .55, .07, 48), gold).position.y = .195;
  attach(new THREE.CylinderGeometry(.47, .50, .05, 48), baseMat).position.y = .255;
  for (const [radius, height] of [[.598, .025], [.553, .152], [.503, .227]]) {
    const ring = attach(new THREE.TorusGeometry(radius, .008, 6, 64), paleGold);
    ring.position.y = height; ring.rotation.x = Math.PI / 2;
  }
  const stem = attach(new THREE.CylinderGeometry(.035, .055, 2.28, 10), gold);
  stem.position.y = 1.4;

  // Candy-cane stripes are vertex colours, keeping each cane in one draw call.
  const caneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -.065, 0), new THREE.Vector3(0, .035, 0),
    new THREE.Vector3(.006, .063, 0), new THREE.Vector3(.026, .074, 0),
    new THREE.Vector3(.046, .063, 0), new THREE.Vector3(.047, .045, 0),
  ]);
  const caneGeometry = new THREE.TubeGeometry(caneCurve, 32, .009, 6, false);
  const caneColours = new Float32Array(caneGeometry.attributes.position.count * 3);
  const redStripe = new THREE.Color(0x8e1930), whiteStripe = new THREE.Color(0xfff2d9);
  for (let i = 0; i < caneGeometry.attributes.position.count; i++) {
    const u = caneGeometry.attributes.uv.getX(i), v = caneGeometry.attributes.uv.getY(i);
    const colour = ((Math.floor(u * 13 + v * .9) % 2) === 0) ? whiteStripe : redStripe;
    colour.toArray(caneColours, i * 3);
  }
  caneGeometry.setAttribute('color', new THREE.BufferAttribute(caneColours, 3));
  const types = [
    { name: 'emerald-jewels', count: 330, geometry: rbox(.052, .052, .052, .009, 1), mat: green },
    { name: 'gold-jewels', count: 250, geometry: rbox(.046, .046, .046, .006, 1), mat: gold },
    { name: 'champagne-baubles', count: 240, geometry: new THREE.SphereGeometry(.030, 10, 8), mat: paleGold },
    { name: 'cranberry-baubles', count: 110, geometry: new THREE.SphereGeometry(.035, 10, 8), mat: red },
    { name: 'striped-candy-canes', count: 55, geometry: caneGeometry, mat: material({ vertexColors: true, roughness: .42 }) },
  ];
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), euler = new THREE.Euler();
  for (const type of types) {
    const instanced = new THREE.InstancedMesh(own(type.geometry), type.mat, type.count);
    instanced.name = `memory-tree-${type.name}`; instanced.castShadow = false;
    instanced.frustumCulled = false; instanced.raycast = noRaycast;
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(instanced);
    const instances = [];
    for (let i = 0; i < type.count; i++) {
      const level = Math.pow(random(), .91), angle = level * Math.PI * 18 + random() * Math.PI * 2;
      const radius = (.86 * Math.pow(1 - level, .94) + .018) * (.77 + random() * .23);
      const a = random() * Math.PI * 2, shell = .60 + random() * .40;
      instances.push({
        tree: new THREE.Vector3(Math.cos(angle) * radius, .39 + level * 2.13, Math.sin(angle) * radius),
        scatter: new THREE.Vector3(Math.cos(a) * 1.30 * shell, .53 + random() * 2.01, Math.sin(a) * .77 * shell),
        size: .66 + random() * .65, phase: random() * Math.PI * 2,
        rotation: [random() * 2, random() * Math.PI * 2, random() * 2],
      });
    }
    pieces.push({ mesh: instanced, instances });
  }

  // A thin warm helix reads as a continuous garland between the ornaments.
  const garlandPoints = [];
  for (let i = 0; i <= 200; i++) {
    const u = i / 200, a = u * Math.PI * 2 * 4.5;
    const r = .88 * (1 - u) + .026;
    garlandPoints.push(new THREE.Vector3(Math.cos(a) * r, .42 + u * 2.10, Math.sin(a) * r));
  }
  const garland = attach(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(garlandPoints), 200, .0032, 4, false), gold, group, 'memory-tree-golden-helix');
  garland.raycast = noRaycast;

  const starGeometry = new THREE.ExtrudeGeometry(starShape(.145, .065), { depth: .025, bevelEnabled: true, bevelThickness: .008, bevelSize: .006, bevelSegments: 2 });
  starGeometry.center();
  const star = attach(starGeometry, material({ color: 0xffd680, metalness: .7, roughness: .2, emissive: 0xf9bb4d, emissiveIntensity: .5 }), group, 'memory-tree-star');
  star.position.y = 2.69;
  const starInset = attach(new THREE.ShapeGeometry(starShape(.089, .038)), glowMat, star);
  starInset.position.z = .029;

  // One small generated texture is shared by the sparkle points and star halo.
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4, d = Math.hypot(x - 15.5, y - 15.5) / 15.5;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
    pixels[i + 3] = Math.round(255 * Math.pow(Math.max(0, 1 - d), 2.7));
  }
  const sparkTexture = own(new THREE.DataTexture(pixels, 32, 32)); sparkTexture.needsUpdate = true;
  const halo = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: sparkTexture, color: 0xffd795, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .7, toneMapped: false })));
  halo.position.copy(star.position); halo.scale.set(.40, .40, 1); halo.raycast = noRaycast; group.add(halo);
  const dustGeometry = own(new THREE.BufferGeometry()), dustPositions = new Float32Array(250 * 3), dustSeeds = [];
  for (let i = 0; i < 250; i++) dustSeeds.push({ phase: random() * Math.PI * 2, u: random(), offset: random() });
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, own(new THREE.PointsMaterial({ map: sparkTexture, color: 0xffe5ad, size: .026, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
  dust.name = 'memory-tree-spiral-sparkles'; dust.frustumCulled = false; dust.raycast = noRaycast; group.add(dust);

  const textureLoader = loadTexture ?? (url => new Promise((resolve, reject) => new THREE.TextureLoader().load(url, resolve, undefined, reject)));
  const photoLoads = [];
  const photoBack = material({ color: 0x234236, roughness: .68, metalness: .12 });
  for (const [index, source] of photos.slice(0, 5).entries()) {
    const photo = typeof source === 'string' ? { src: source } : source;
    const frame = new THREE.Group(); frame.name = `memory-photo-${index}`;
    frame.userData.photoIndex = index; frame.userData.photoSource = photo.src ?? photo.path ?? photo.url;
    frame.userData.loaded = false;
    const plate = attach(rbox(1, 1, .028, .02, 2), gold, frame, 'memory-photo-frame');
    const mat = attach(rbox(1, 1, .008, .012, 2), cream, frame, 'memory-photo-mat'); mat.position.z = .019;
    const photoMaterial = own(new THREE.MeshBasicMaterial({ color: 0xf4ead8, toneMapped: false, side: THREE.DoubleSide }));
    const image = attach(new THREE.PlaneGeometry(1, 1), photoMaterial, frame, 'memory-photo-image'); image.position.z = .026;
    const backing = attach(rbox(1, 1, .004, .018, 2), photoBack, frame, 'memory-photo-backing'); backing.position.z = -.017;
    const seal = attach(new THREE.ShapeGeometry(starShape(.025, .011)), paleGold, frame, 'memory-photo-seal'); seal.position.z = -.021; seal.rotation.y = Math.PI;
    const loop = attach(new THREE.TorusGeometry(.017, .0035, 5, 12), paleGold, frame, 'memory-photo-loop');
    const fit = (width, height) => {
      const aspect = width > 0 && height > 0 && Number.isFinite(width / height) ? width / height : .75;
      const h = Math.min(.44, .36 / aspect), w = h * aspect;
      image.scale.set(w, h, 1); plate.scale.set(w + .053, h + .053, 1);
      mat.scale.set(w + .020, h + .020, 1); backing.scale.set(w + .031, h + .031, 1);
      loop.position.y = (h + .053) / 2 + .012;
      frame.userData.photoSize = [w, h]; frame.userData.aspect = aspect;
    };
    fit(photo.width, photo.height);
    const u = .17 + index * .145, angle = Math.PI + index * 2.39996323;
    const radius = .82 * (1 - u) + .18;
    const treePosition = new THREE.Vector3(Math.cos(angle) * radius, .55 + index * .40, Math.sin(angle) * radius);
    const scatterAngle = Math.PI * .92 + index * Math.PI * .44;
    const scatterPosition = new THREE.Vector3(Math.cos(scatterAngle) * 1.17, .75 + index * .35, Math.sin(scatterAngle) * .65);
    frame.position.copy(treePosition); frame.rotation.y = Math.atan2(treePosition.x, treePosition.z);
    frame.userData.treePosition = treePosition; frame.userData.scatterPosition = scatterPosition;
    register(frame, `點選 · 看第 ${index + 1} 張回憶`, () => onPhoto(index), { priority: 3, reach: 3.5 });
    group.add(frame); photoFrames.push(frame);
    const src = frame.userData.photoSource;
    if (src) photoLoads.push(Promise.resolve().then(() => textureLoader(resolveAsset(src))).then(texture => {
      if (!texture?.isTexture) throw new TypeError('Photo loader must return a THREE.Texture');
      if (disposed) { texture.dispose(); return; }
      own(texture); texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4; texture.needsUpdate = true;
      photoMaterial.map = texture; photoMaterial.color.set(0xffffff); photoMaterial.needsUpdate = true;
      fit(texture.image?.naturalWidth ?? texture.image?.width ?? photo.width, texture.image?.naturalHeight ?? texture.image?.height ?? photo.height);
      frame.userData.loaded = true;
    }).catch(() => { frame.userData.loadFailed = true; }));
  }

  const hit = attach(new THREE.ConeGeometry(.86, 2.22, 16), own(new THREE.MeshBasicMaterial({ visible: false })), group, 'memory-tree-hit');
  hit.position.y = 1.43;
  register(hit, '', () => api.toggle(), { priority: 1, reach: 3.5,
    labelFn: () => expanded ? '點選 · 讓回憶回到樹上' : '點選 · 讓回憶綻開' });

  const viewerLocal = new THREE.Vector3(), frameWorld = new THREE.Vector3(), inverseWorld = new THREE.Matrix4();
  function update(t = 0, dt = 0, viewer) {
    if (disposed) return;
    t = Number.isFinite(t) ? t : 0; dt = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
    const target = expanded ? 1 : 0;
    blend = reducedMotion ? target : target > blend ? Math.min(target, blend + dt / 1.05) : Math.max(target, blend - dt / 1.05);
    const eased = blend * blend * (3 - 2 * blend), moving = blend !== previousBlend;
    if (moving || !reducedMotion) {
      for (const { mesh: instanced, instances } of pieces) {
        instances.forEach((item, i) => {
          position.copy(item.tree).lerp(item.scatter, eased);
          if (!reducedMotion) position.y += Math.sin(t * .75 + item.phase) * .009 * eased;
          euler.set(item.rotation[0] * eased, item.rotation[1] + (reducedMotion ? 0 : t * .045), item.rotation[2] * eased);
          rotation.setFromEuler(euler); scale.setScalar(item.size);
          matrix.compose(position, rotation, scale); instanced.setMatrixAt(i, matrix);
        });
        instanced.instanceMatrix.needsUpdate = true;
        if (moving) { instanced.computeBoundingBox(); instanced.computeBoundingSphere(); }
      }
    }
    garland.scale.setScalar(1 - eased * .04); garland.visible = blend < .94;
    star.rotation.y = reducedMotion ? 0 : Math.sin(t * .14) * .24;
    halo.material.opacity = reducedMotion ? .55 : .55 + Math.sin(t * 1.1) * .12;
    for (let i = 0; i < dustSeeds.length; i++) {
      const d = dustSeeds[i], u = reducedMotion ? d.u : (d.u + t * .018) % 1;
      const a = d.phase + u * Math.PI * 9 + (reducedMotion ? 0 : t * .10);
      const r = (.90 * (1 - u) + .05) * (1 - eased) + (.4 + d.offset * .85) * eased;
      dustPositions[i * 3] = Math.cos(a) * r;
      dustPositions[i * 3 + 1] = .42 + u * 2.12;
      dustPositions[i * 3 + 2] = Math.sin(a) * r * (1 - .4 * eased);
    }
    dustGeometry.attributes.position.needsUpdate = true;
    dustGeometry.computeBoundingBox();
    group.updateWorldMatrix(true, false);
    const viewerPosition = viewer?.isVector3 ? viewer : viewer?.position;
    if (viewerPosition?.isVector3) viewerLocal.copy(viewerPosition).applyMatrix4(inverseWorld.copy(group.matrixWorld).invert());
    for (const frame of photoFrames) {
      frame.position.copy(frame.userData.treePosition).lerp(frame.userData.scatterPosition, eased);
      if (viewerPosition?.isVector3) {
        frameWorld.copy(viewerLocal).sub(frame.position);
        if (frameWorld.x * frameWorld.x + frameWorld.z * frameWorld.z > .01) {
          const angle = Math.atan2(frameWorld.x, frameWorld.z), delta = Math.atan2(Math.sin(angle - frame.rotation.y), Math.cos(angle - frame.rotation.y));
          frame.rotation.y += delta * (reducedMotion ? 1 : 1 - Math.exp(-dt * 7));
        }
      }
    }
    previousBlend = blend;
  }
  const api = {
    group, update, photoFrames, ready: Promise.all(photoLoads),
    setExpanded(value) { if (disposed || expanded === !!value) return; expanded = !!value; onModeChange(expanded); if (reducedMotion) update(); },
    toggle() { api.setExpanded(!expanded); },
    get expanded() { return expanded; },
    dispose() {
      if (disposed) return; disposed = true;
      for (const object of registrations) { const index = interactives.indexOf(object); if (index !== -1) interactives.splice(index, 1); delete object.userData.interact; }
      group.removeFromParent();
      for (const resource of resources) resource.dispose();
      resources.clear();
    },
  };
  update();
  return api;
}
