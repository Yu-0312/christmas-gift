import * as THREE from 'three';
import { Batcher } from './batch.js';
import { M } from './cabin.js';
import { DOME, HULL } from './ship.js';
import { rbox, mesh, textTexture, knitTexture, addBoxCollider, collisionLevel } from './util.js';

// The continuous timber route is visible from the doorway and joins the
// existing north deck. Its corners remain clear of machinery and chair backs.
export function buildRoofTerrace(parent, seats, deckTexture) {
  const group = new THREE.Group(); group.name = 'roof-observation-terrace'; parent.add(group);
  const B = new Batcher(), base = HULL.top, floor = DOME.floorY;
  const timber = new THREE.MeshStandardMaterial({ map: deckTexture, color: 0xd6c2aa, roughness: .82, metalness: .025 });
  const edging = new THREE.MeshStandardMaterial({ color: 0x76533c, metalness: .55, roughness: .5 });
  const paths = [
    [DOME.x + DOME.len / 2, 16.85, 3.38, 5.62],
    [15.05, 16.85, -.45, 3.38],
    [11.95, 16.85, -1.7, -.45],
    [7.8, 11.95, -3.25, -.45],
  ];
  for (const [x0, x1, z0, z1] of paths) {
    const count = Math.ceil((z1 - z0) / .22), spacing = (z1 - z0) / count;
    for (let i = 0; i < count; i++) {
      const plank = rbox(x1 - x0, .06, spacing - .007, .006, 1);
      const uv = plank.attributes.uv;
      for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) * (x1 - x0) / 2.2, uv.getY(n) * spacing / .22);
      B.add(plank, timber, [(x0 + x1) / 2, floor - .03, z0 + (i + .5) * spacing]);
    }
    // Flush side edging, never a barrier across the walking route.
    for (const x of [x0, x1]) B.add(rbox(.025, .045, z1 - z0, .006, 1), edging, [x, floor - .026, (z0 + z1) / 2]);
  }

  const cushionMaterials = [
    new THREE.MeshStandardMaterial({ color: 0xe2e4d5, map: knitTexture('#97afa7', '#c7d5cb'), roughness: .98 }),
    new THREE.MeshStandardMaterial({ color: 0xece1d3, map: knitTexture('#c8b59a', '#ebe2d0'), roughness: .98 }),
  ];
  const piping = new THREE.MeshStandardMaterial({ color: 0xd7cdb8, roughness: .95 });
  const chairGroups = new Map();
  for (const [index, seat] of seats.filter(seat => seat.kind === 'terrace').entries()) {
    const chair = new THREE.Group(); chair.name = `roof-chair-${seat.id}`;
    chair.position.set(seat.position[0], base, seat.position[2]); group.add(chair);
    const C = new Batcher(), fabric = cushionMaterials[index % cushionMaterials.length];
    // Four grounded tapered legs, connected rails and rounded walnut arms.
    for (const x of [-.335, .335]) for (const z of [-.29, .29]) {
      C.add(new THREE.CylinderGeometry(.027, .034, .45, 10), M.walnut, [x, .225, z]);
      C.add(new THREE.CylinderGeometry(.036, .036, .035, 10), M.copperDark, [x, .0175, z]);
    }
    for (const x of [-.335, .335]) {
      C.add(rbox(.065, .065, .72, .016, 2), M.walnut, [x, .41, 0]);
      for (const z of [-.25, .29]) C.add(rbox(.035, .25, .035, .01, 2), M.copperDark, [x, .57, z]);
      C.add(rbox(.095, .055, .74, .025, 3), M.walnutLight, [x, .705, .005]);
    }
    for (const z of [-.32, .32]) C.add(rbox(.72, .065, .055, .012, 2), M.walnut, [0, .41, z]);
    C.add(rbox(.64, .095, .63, .045, 4), fabric, [0, .49, -.015]);
    // The visible piping follows the same rounded cushion boundary.
    const seam = new THREE.CatmullRomCurve3([
      [-.25,.496,-.327],[.25,.496,-.327],[.315,.496,-.26],[.315,.496,.23],
      [.25,.496,.298],[-.25,.496,.298],[-.315,.496,.23],[-.315,.496,-.26],
    ].map(p => new THREE.Vector3(...p)), true, 'centripetal');
    C.add(new THREE.TubeGeometry(seam, 64, .0033, 5, true), piping);
    for (const x of [-.315, .315]) C.add(rbox(.045, .69, .045, .014, 2), M.walnut, [x, .765, .34], [.11, 0, 0]);
    C.add(rbox(.70, .06, .065, .02, 3), M.walnutLight, [0, 1.09, .375]);
    C.add(rbox(.60, .46, .095, .042, 4), fabric, [0, .843, .344], [.11, 0, 0]);
    for (const x of [-.16, .16]) C.add(new THREE.SphereGeometry(.014, 10, 6), piping, [x, .84, .291], [0, 0, 0], [1, 1, .32]);
    C.build(chair, 'roof-terrace-chair-detail');
    const previous = collisionLevel.current; collisionLevel.current = 1;
    addBoxCollider(seat.position[0] - .40, seat.position[2] - .37, seat.position[0] + .40, seat.position[2] + .43, 'terrace-chair');
    collisionLevel.current = previous;
    chairGroups.set(seat.id, chair);
  }

  const warm = new THREE.MeshStandardMaterial({ color: 0xfff1d8, emissive: 0xffd5a0, emissiveIntensity: 1.2, roughness: .6 });
  // Low lamps mark the turn and sides; nothing stands in front of the chairs.
  for (const [x, z] of [[16.6, 2.5], [16.6, -.15], [12.1, -.18], [7.95, -.75], [11.8, -.75]]) {
    B.add(new THREE.CylinderGeometry(.065, .09, .32, 12), M.copperDark, [x, floor + .16, z]);
    B.add(new THREE.CylinderGeometry(.064, .064, .065, 12), warm, [x, floor + .305, z], [0, 0, 0], [1, 1, 1], { cast: false });
    B.add(new THREE.CylinderGeometry(.085, .085, .025, 12), edging, [x, floor + .35, z]);
  }
  for (const [x, z] of [[8.25, -.50], [11.55, -.50]]) {
    const light = new THREE.PointLight(0xffead2, 4.5, 5, 2); light.position.set(x, floor + 1.5, z); group.add(light);
  }
  const label = textTexture('← 觀星露台 · TERRACE', { w: 1024, h: 128, font: 'bold 55px sans-serif', color: '#f4dfbb', bg: '#26352f' });
  const sign = mesh(new THREE.PlaneGeometry(1.5, .1875), new THREE.MeshBasicMaterial({ map: label }), 16.57, floor + .73, 2.0, group, { cast: false });
  sign.rotation.y = -Math.PI / 2; sign.name = 'terrace-direction-sign';
  B.add(rbox(.05, .81, .055, .01), M.copperDark, [16.60, floor + .405, 2.0]);
  B.build(group, 'roof-terrace-timber-and-lights');
  return { group, paths, chairGroups };
}
