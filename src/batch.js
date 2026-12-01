import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Static geometry batcher: merges by material to keep draw calls low.
export class Batcher {
  constructor() { this.map = new Map(); }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], { cast = true, recv = true } = {}) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale));
    return this.addM(geo, mat, m, { cast, recv });
  }
  addM(geo, mat, matrix, { cast = true, recv = true } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.clearGroups();
    const key = mat.uuid + (cast ? 'c' : '') + (recv ? 'r' : '');
    if (!this.map.has(key)) this.map.set(key, { mat, geos: [], cast, recv });
    this.map.get(key).geos.push(g);
  }
  // add a mesh's geometry with its world transform relative to parent group
  addObject(obj, mat) { obj.updateMatrixWorld(true); this.addM(obj.geometry, mat || obj.material, obj.matrixWorld); }
  build(parent, name = 'batch') {
    const out = [];
    for (const { mat, geos, cast, recv } of this.map.values()) {
      const merged = mergeGeometries(geos, false);
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = cast; m.receiveShadow = recv; m.name = name;
      m.matrixAutoUpdate = false; m.updateMatrix();
      parent.add(m); out.push(m);
      geos.forEach((g) => g.dispose());
    }
    this.map.clear();
    return out;
  }
}
