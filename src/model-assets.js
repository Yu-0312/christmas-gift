import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GLB_MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const DECODER_EXTENSIONS = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu']);
const SUPPORTED_EXTENSIONS = new Set([
  'KHR_lights_punctual', 'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_dispersion',
  'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_transmission', 'KHR_materials_volume',
  'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_emissive_strength', 'KHR_materials_anisotropy',
  'KHR_texture_transform', 'KHR_mesh_quantization', 'EXT_texture_webp', 'EXT_texture_avif',
  'EXT_mesh_gpu_instancing', 'EXT_materials_bump',
]);
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif']);
const requireModel = (condition, message) => { if (!condition) throw new Error(`GLB: ${message}`); };

export function modelSpec(entry, defaultHeight = .5) {
  const spec = typeof entry === 'string' ? { url: entry } : entry;
  if (!spec || typeof spec.url !== 'string' || !spec.url.trim()) throw new Error('Model entry needs a URL.');
  const height = spec.height ?? defaultHeight, yaw = spec.yaw ?? 0;
  if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(yaw)) throw new Error('Model height must be positive and yaw must be finite.');
  return { url: spec.url.trim(), height, yaw };
}

/** Public asset paths are project-relative, including /models/... on a subpath deployment. */
export function resolveModelURL(entry, options = {}) {
  const { url } = modelSpec(entry, options.height);
  if (/^(?:data:|https?:\/\/|blob:)/i.test(url)) return url;
  if (/^[a-z][a-z\d+.-]*:|^\/\//i.test(url) || url.includes('\\')) throw new Error('Unsupported model URL.');
  const base = options.baseURL ?? import.meta.env?.BASE_URL ?? './';
  const documentURL = options.documentURL ?? globalThis.document?.baseURI;
  if (!documentURL) throw new Error('A document URL is required to resolve a local model.');
  return new URL(url.replace(/^\/+/, ''), new URL(base, documentURL)).href;
}

function bytesOf(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError('Expected GLB binary bytes.');
}

/** Portability checks, not a replacement for the complete Khronos glTF validator. */
export function inspectGLB(data) {
  const bytes = bytesOf(data), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  requireModel(bytes.length >= 20, 'file is too short');
  requireModel(view.getUint32(0, true) === GLB_MAGIC, 'expected a binary .glb file');
  requireModel(view.getUint32(4, true) === 2, 'only glTF 2.0 is supported');
  requireModel(view.getUint32(8, true) === bytes.length, 'declared file length differs from its bytes');
  let json, binLength = 0, offset = 12, chunks = 0;
  while (offset < bytes.length) {
    requireModel(offset + 8 <= bytes.length, 'truncated chunk header');
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    requireModel(length % 4 === 0 && offset + 8 + length <= bytes.length, 'invalid or truncated chunk');
    requireModel(chunks > 0 || type === JSON_CHUNK, 'JSON must be the first chunk');
    if (type === JSON_CHUNK) {
      requireModel(!json, 'duplicate JSON chunk');
      json = JSON.parse(new TextDecoder().decode(bytes.subarray(offset + 8, offset + 8 + length)));
    } else if (type === BIN_CHUNK) {
      requireModel(binLength === 0, 'duplicate binary chunk'); binLength = length;
    }
    offset += 8 + length; chunks++;
  }
  requireModel(json?.asset?.version === '2.0', 'asset.version must be 2.0');
  for (const name of json.extensionsRequired ?? []) {
    requireModel(SUPPORTED_EXTENSIONS.has(name), `required extension ${name} is not bundled; export an uncompressed GLB`);
  }
  const checkExtensions = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const name of Object.keys(value.extensions ?? {})) requireModel(!DECODER_EXTENSIONS.has(name), `${name} needs an external decoder; export uncompressed geometry and PNG/JPEG/WebP textures`);
    for (const child of Object.values(value)) if (typeof child === 'object') checkExtensions(child);
  };
  checkExtensions(json);
  const buffers = json.buffers ?? [], views = json.bufferViews ?? [], accessors = json.accessors ?? [];
  buffers.forEach((buffer, index) => {
    requireModel(Number.isInteger(buffer.byteLength) && buffer.byteLength >= 0, `buffer ${index} has an invalid length`);
    if (buffer.uri !== undefined) {
      requireModel(/^data:application\/(?:octet-stream|gltf-buffer);base64,[a-z\d+/]*={0,2}$/i.test(buffer.uri), `buffer ${index} must be embedded, not ${String(buffer.uri).slice(0, 100)}`);
      const payload = buffer.uri.slice(buffer.uri.indexOf(',') + 1);
      requireModel(atob(payload).length >= buffer.byteLength, `buffer ${index} data is truncated`);
    } else {
      requireModel(index === 0 && binLength >= buffer.byteLength && binLength - buffer.byteLength <= 3, `buffer ${index} has no complete embedded binary data`);
    }
  });
  views.forEach((v, index) => {
    requireModel(Number.isInteger(v.buffer) && buffers[v.buffer], `bufferView ${index} has no buffer`);
    requireModel(Number.isInteger(v.byteLength) && v.byteLength > 0 && Number.isInteger(v.byteOffset ?? 0) && (v.byteOffset ?? 0) >= 0, `bufferView ${index} has invalid bounds`);
    requireModel((v.byteOffset ?? 0) + v.byteLength <= buffers[v.buffer].byteLength, `bufferView ${index} exceeds its buffer`);
  });
  (json.images ?? []).forEach((image, index) => {
    if (image.uri !== undefined) {
      requireModel(/^data:image\/(?:png|jpeg|webp|avif);base64,[a-z\d+/]+=*$/i.test(image.uri), `image ${index} must be embedded PNG/JPEG/WebP/AVIF`);
    } else requireModel(Number.isInteger(image.bufferView) && views[image.bufferView] && IMAGE_MIMES.has(image.mimeType), `image ${index} needs an embedded PNG/JPEG/WebP/AVIF bufferView`);
  });
  let triangles = 0, vertices = 0;
  for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives ?? []) {
    const position = accessors[primitive.attributes?.POSITION];
    requireModel(position && Number.isInteger(position.count) && position.count > 0, 'mesh has no valid POSITION accessor');
    const count = primitive.indices === undefined ? position.count : accessors[primitive.indices]?.count;
    requireModel(Number.isInteger(count) && count > 0, 'mesh has invalid indices');
    vertices += position.count;
    if (primitive.mode === undefined || primitive.mode === 4) triangles += Math.floor(count / 3);
    else if (primitive.mode === 5 || primitive.mode === 6) triangles += Math.max(0, count - 2);
  }
  requireModel(triangles > 0, 'no triangle mesh was found');
  return { bytes: bytes.length, triangles, vertices, meshes: (json.meshes ?? []).length, materials: (json.materials ?? []).length, textures: (json.textures ?? []).length, animations: (json.animations ?? []).length };
}

/** Preserve authored node transforms; apply fitting to an outer group instead. */
export function normalizeModelScene(scene, { height = .5, yaw = 0 } = {}) {
  requireModel(Number.isFinite(height) && height > 0 && Number.isFinite(yaw), 'fitting height and yaw must be finite, with positive height');
  const root = new THREE.Group(); root.name = 'Imported GLB'; root.add(scene); root.rotation.y = yaw;
  const remove = [];
  root.traverse((object) => {
    if (object.isLight || object.isCamera) remove.push(object);
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    object.receiveShadow = false;
    object.castShadow = materials.every(material => !material.transparent && (material.transmission ?? 0) === 0);
    for (const material of materials) if (material.transparent || (material.transmission ?? 0) > 0) {
      material.depthWrite = false; material.forceSinglePass = true;
    }
  });
  for (const object of remove) object.removeFromParent();
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3());
  requireModel(!box.isEmpty() && [...box.min, ...box.max].every(Number.isFinite) && size.y > 1e-6, 'scene has no finite, nonzero height');
  root.scale.setScalar(height / size.y); root.updateMatrixWorld(true); box.setFromObject(root, true);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z); root.updateMatrixWorld(true);
  return root;
}

/** No file:// fetch is needed for offline editions: embedded bytes are parsed directly. */
export async function loadModelAsset(entry, options = {}) {
  const spec = modelSpec(entry, options.height), url = resolveModelURL(entry, options);
  let buffer;
  if (/^data:/i.test(url)) {
    const match = /^data:model\/gltf-binary;base64,([a-z\d+/]*={0,2})$/i.exec(url);
    if (!match) throw new Error('Expected an embedded binary GLB data URI.');
    buffer = Uint8Array.from(atob(match[1]), char => char.charCodeAt(0)).buffer;
  } else {
    const response = await fetch(url, { signal: options.signal });
    if (!response.ok) throw new Error(`Model request failed (${response.status}).`);
    buffer = await response.arrayBuffer();
  }
  const metadata = inspectGLB(buffer);
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const root = normalizeModelScene(gltf.scene, spec);
  root.userData.modelAsset = { ...metadata, height: spec.height, yaw: spec.yaw, animated: false };
  return root;
}
