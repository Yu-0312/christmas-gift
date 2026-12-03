// The first-version gift toys, restored from the original build of this gift:
// a knitted Christmas tree with a little knitted penguin (Gaussian splats), a
// snowman, a reindeer, a bear in a knitted jumper, a small robot and a
// gingerbread cookie. Each design also has a second colourway so all twelve
// boxes hold a first-version toy.
import * as THREE from 'three';
import { rnd, rbox, mesh, knitTexture } from './util.js';

const rr = (a, b) => a + (b - a) * rnd();
const textureCache = new Map();
function knit(base, stripe) {
  const key = `${base}|${stripe}`;
  if (!textureCache.has(key)) textureCache.set(key, knitTexture(base, stripe));
  return textureCache.get(key);
}

export const CLASSIC_TOYS = ['snowman', 'reindeer', 'bear', 'robot', 'ginger'];

/** Build one first-version toy. Sets toy.head to the group the gift animates. */
export function createClassicToy(kind, toy, v = {}) {
  const root = new THREE.Group();
  const mat = (color, roughness = .42, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .02, ...extra });
  const ball = (radius, material, x, y, z, sx = 1, sy = 1, sz = 1, parent = root) => {
    const m = mesh(new THREE.SphereGeometry(radius, 40, 28), material, x, y, z, parent);
    m.scale.set(sx, sy, sz); return m;
  };
  const eye = mat(0x120d0a, .15), blush = mat(0xff8a8a, .6);
  // Two glossy eyes and two soft cheeks on a head of radius r.
  const face = (parent, y, z, r) => {
    ball(r * .11, eye, -r * .33, y + r * .08, z, 1, 1.2, .6, parent);
    ball(r * .11, eye, r * .33, y + r * .08, z, 1, 1.2, .6, parent);
    ball(r * .12, blush, -r * .55, y - r * .12, z - r * .08, 1, .6, .4, parent);
    ball(r * .12, blush, r * .55, y - r * .12, z - r * .08, 1, .6, .4, parent);
  };
  const head = new THREE.Group(); toy.head = head;

  if (kind === 'snowman') {
    const snow = mat(0xf4f0ea, .55), coal = mat(0x2b1d16);
    ball(.15, snow, 0, .14, 0, 1, .92, 1);
    ball(.035, coal, 0, .2, .14); ball(.03, coal, 0, .12, .148);
    head.position.y = .33; root.add(head);
    ball(.11, snow, 0, 0, 0, 1, 1, 1, head); face(head, 0, .1, .11);
    const nose = mesh(new THREE.ConeGeometry(.018, .08, 16), mat(0xf08a2a), 0, -.005, .135, head); nose.rotation.x = Math.PI / 2;
    const hatMat = mat(0x1c1715, .4);
    mesh(new THREE.CylinderGeometry(.1, .1, .012, 32), hatMat, 0, .09, 0, head);
    mesh(new THREE.CylinderGeometry(.065, .068, .1, 32), hatMat, 0, .14, 0, head);
    mesh(new THREE.CylinderGeometry(.069, .069, .02, 32), mat(v.band ?? 0x9c1f1d), 0, .105, 0, head);
    const scarfMat = new THREE.MeshStandardMaterial({ map: knit(v.scarf ?? '#a3221f', v.scarfStripe ?? '#efe2c8'), roughness: 1 });
    mesh(new THREE.TorusGeometry(.095, .03, 14, 32), scarfMat, 0, .255, 0, root).rotation.x = Math.PI / 2;
    mesh(rbox(.05, .14, .025, .012), scarfMat, .06, .19, .09, root).rotation.z = .3;
  } else if (kind === 'reindeer') {
    const fur = mat(v.fur ?? 0x9a6a43, .8), light = mat(0xe8d2b0, .8), antler = mat(0x5a3a22, .7);
    ball(.13, fur, 0, .15, 0, 1, 1.1, .95); ball(.09, light, 0, .14, .06, 1, 1.1, .6);
    for (const s of [-1, 1]) { ball(.045, fur, s * .08, .035, .04, 1, .8, 1.2); ball(.04, fur, s * .13, .17, .03, .8, 1.3, .8); }
    head.position.y = .36; root.add(head);
    ball(.12, fur, 0, 0, 0, 1, .95, .95, head);
    ball(.07, light, 0, -.035, .08, 1.1, .8, .9, head);
    ball(.028, mat(0xd8231c, .2, { emissive: 0x660a06 }), 0, -.01, .15, 1, 1, 1, head);
    face(head, .03, .1, .12);
    for (const s of [-1, 1]) {
      ball(.035, fur, s * .12, .04, -.01, 1.6, .6, .8, head);
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * .05, .08, 0), new THREE.Vector3(s * .09, .18, -.02), new THREE.Vector3(s * .16, .24, -.01)]), 16, .012, 8), antler, 0, 0, 0, head);
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * .09, .17, -.02), new THREE.Vector3(s * .06, .23, 0)]), 8, .009, 8), antler, 0, 0, 0, head);
    }
    mesh(new THREE.TorusGeometry(.085, .018, 12, 28), mat(v.collar ?? 0xc9a24a, .3, { metalness: .7 }), 0, .25, 0, root).rotation.x = Math.PI / 2;
  } else if (kind === 'bear') {
    const fur = mat(v.fur ?? 0xf2ece2, .75);
    const jumper = new THREE.MeshStandardMaterial({ map: knit(v.jumper ?? '#2f5a3a', v.jumperStripe ?? '#e8d6b6'), roughness: 1 });
    ball(.14, jumper, 0, .15, 0, 1, 1.05, .95);
    for (const s of [-1, 1]) { ball(.05, fur, s * .08, .035, .05, 1, .8, 1.2); ball(.045, jumper, s * .14, .17, .02, .8, 1.4, .8); }
    head.position.y = .37; root.add(head);
    ball(.13, fur, 0, 0, 0, 1.05, .95, .95, head);
    ball(.06, mat(v.muzzle ?? 0xf8f4ee, .7), 0, -.035, .1, 1.1, .8, .8, head);
    ball(.02, eye, 0, -.015, .155, 1.2, .9, .8, head);
    face(head, .03, .11, .13);
    for (const s of [-1, 1]) { ball(.04, fur, s * .1, .1, -.01, 1, 1, .6, head); ball(.022, mat(0xe8b8b0, .7), s * .1, .1, .01, 1, 1, .5, head); }
  } else if (kind === 'robot') {
    const shell = mat(v.shell ?? 0xe8dcc4, .35), copper = mat(0xc8956a, .3, { metalness: .85 });
    mesh(rbox(.22, .2, .16, .05, 4), shell, 0, .14, 0, root);
    mesh(rbox(.12, .08, .02, .015), mat(0x1a1410, .3), 0, .15, .08, root);
    mesh(new THREE.CircleGeometry(.018, 20), new THREE.MeshBasicMaterial({ color: 0xffb25e }), -.03, .15, .091, root);
    mesh(new THREE.CircleGeometry(.012, 20), new THREE.MeshBasicMaterial({ color: v.light ?? 0x5fe4d8 }), .03, .155, .091, root);
    for (const s of [-1, 1]) {
      mesh(rbox(.06, .05, .08, .02), copper, s * .06, .025, .01, root);
      mesh(new THREE.CapsuleGeometry(.025, .09, 8, 16), shell, s * .135, .15, 0, root).rotation.z = s * .35;
    }
    head.position.y = .33; root.add(head);
    mesh(rbox(.24, .18, .19, .07, 5), shell, 0, 0, 0, head);
    mesh(rbox(.19, .11, .02, .04, 4), mat(0x15110e, .2), 0, 0, .095, head);
    for (const s of [-1, 1]) mesh(new THREE.CircleGeometry(.02, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(v.eyes ?? 0xffc27a).multiplyScalar(1.6) }), s * .045, .005, .106, head);
    for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(.03, .03, .03, 20), copper, s * .13, 0, 0, head).rotation.z = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(.006, .006, .08, 8), copper, 0, .13, 0, head);
    mesh(new THREE.SphereGeometry(.022, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(v.bulb ?? 0xff6060).multiplyScalar(1.8) }), 0, .18, 0, head);
  } else {
    // gingerbread cookie
    const dough = mat(v.dough ?? 0xa8642e, .7), icing = mat(0xfaf5ea, .4);
    ball(.13, dough, 0, .15, 0, 1, 1.05, .7);
    for (const s of [-1, 1]) {
      mesh(new THREE.CapsuleGeometry(.045, .06, 8, 16), dough, s * .06, .05, 0, root).rotation.z = s * .2;
      mesh(new THREE.CapsuleGeometry(.04, .08, 8, 16), dough, s * .15, .19, 0, root).rotation.z = s;
    }
    const buttons = v.buttons ?? [0xb8231f, 0x2e6a3a, 0xc9a24a];
    for (let k = 0; k < 3; k++) ball(.016, mat(buttons[k], .3), 0, .2 - k * .055, .09);
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, n) => new THREE.Vector3(-.08 + n * .02, .06 + (n % 2 ? .012 : -.012), .095))), 30, .005, 6), icing, 0, 0, 0, root);
    head.position.y = .35; root.add(head);
    ball(.11, dough, 0, 0, 0, 1, 1, .72, head); face(head, 0, .07, .11);
    mesh(new THREE.TorusGeometry(.035, .006, 8, 20, Math.PI), icing, 0, -.02, .078, head).rotation.z = Math.PI;
    mesh(new THREE.TorusGeometry(.12, .012, 12, 40), mat(0xc8956a, .3, { metalness: .85 }), 0, -.02, 0, head).rotation.x = Math.PI / 2 - .2;
  }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.name = `classic-${kind}`;
  return root;
}

/** The first-version splat gift: a knitted tree and a little knitted penguin. */
export function knitTreeAndPenguin(s, v = {}) {
  const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color(), euler = new THREE.Euler();
  const push = (x, y, z, r, color, opacity = 1, flat = 1) => {
    c.set(x, y, z); sc.set(r, r * flat, r); q.setFromEuler(euler.set(rnd() * 6, rnd() * 6, rnd() * 6)); s.pushSplat(c, sc, q, opacity, color);
  };
  const treeX = -.13, H = .62, R = .2;
  for (let i = 0; i < 26000; i++) {
    const h = rnd() ** .85 * H, radius = R * (1 - h / H) + .008, a = rnd() * Math.PI * 2, row = Math.floor(h / .022);
    const stitch = Math.sin(a * 28 + (row % 2) * 1.5) * .5 + .5, rad = radius * (.97 + stitch * .05);
    const rgb = row % 6 === 0 ? [.78, .15, .13] : row % 6 === 3 ? [.92, .86, .72] : [.12, .42, .2], f = .75 + stitch * .35;
    col.setRGB(rgb[0] * f, rgb[1] * f, rgb[2] * f); push(treeX + Math.cos(a) * rad, h + .06, Math.sin(a) * rad, .0065, col, .95);
  }
  const baubles = [[1, .8, .3], [.9, .2, .2], [.95, .95, .9], [.4, .6, 1]];
  for (let k = 0; k < 18; k++) {
    const h = rr(.05, .5), radius = R * (1 - h / H) + .012, a = rnd() * 6.283, rgb = baubles[k % 4];
    for (let j = 0; j < 220; j++) {
      const d = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar(.018 * Math.cbrt(rnd()));
      col.setRGB(rgb[0], rgb[1], rgb[2]); push(treeX + Math.cos(a) * radius + d.x, h + .06 + d.y, Math.sin(a) * radius + d.z, .004, col);
    }
  }
  for (let n = 0; n < 1800;) {
    const a = rnd() * Math.PI * 2, r = rnd(), limit = .045 * (.55 + .45 * Math.abs(Math.cos(a * 2.5)) ** 4);
    if (r * .06 > limit) continue;
    col.setRGB(1, .82, .3); push(treeX + Math.cos(a) * r * .06, .7 + Math.sin(a) * r * .06, rr(-.008, .008), .005, col); n++;
  }
  for (let i = 0; i < 1600; i++) {
    const a = rnd() * 6.28, r = .03 * Math.sqrt(rnd());
    col.setRGB(.45, .28, .15); push(treeX + Math.cos(a) * r, rnd() * .07, Math.sin(a) * r, .006, col);
  }
  const px = .16, body = v.penguin ?? [.16, .36, .78], flipper = v.flipper ?? [.12, .3, .7];
  const blob = (cx, cy, cz, rx, ry, rz, count, colorAt, size = .006) => {
    for (let i = 0; i < count; i++) {
      const d = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), k = .92 + rnd() * .08;
      const p = new THREE.Vector3(d.x * rx * k, d.y * ry * k, d.z * rz * k), rgb = colorAt(d, p);
      col.setRGB(rgb[0], rgb[1], rgb[2]); push(cx + p.x, cy + p.y, cz + p.z, size, col);
    }
  };
  const rows = d => .8 + .25 * (Math.sin(d.y * 60) * .5 + .5);
  blob(px, .17, 0, .12, .16, .11, 14000, d => { const n = rows(d); return d.z > .35 && d.y < .6 ? [.95 * n, .93 * n, .86 * n] : [body[0] * n, body[1] * n, body[2] * n]; });
  blob(px, .38, .01, .095, .085, .09, 8000, d => { const n = rows(d); return d.z > .45 && d.y < .55 && Math.abs(d.x) < .75 ? [.95 * n, .93 * n, .86 * n] : [body[0] * n, body[1] * n, body[2] * n]; });
  for (const side of [-1, 1]) blob(px + side * .032, .395, .083, .012, .014, .006, 300, () => [.02, .02, .03], .004);
  blob(px, .37, .1, .02, .014, .025, 600, () => [1, .55, .15], .004);
  for (const side of [-1, 1]) blob(px + side * .125, .19, 0, .022, .09, .05, 1600, () => flipper, .005);
  for (const side of [-1, 1]) blob(px + side * .05, .012, .06, .04, .012, .05, 700, () => [1, .55, .15], .005);
  const scarfA = v.scarf ?? [.85, .15, .15], scarfB = v.scarfStripe ?? [.95, .9, .82], hat = v.hat ?? [.8, .12, .12];
  for (let i = 0; i < 3500; i++) {
    const a = rnd() * 6.283, y = .3 + rr(-.015, .015), stripe = Math.floor(a / 6.283 * 14) % 2, rgb = stripe ? scarfA : scarfB;
    col.setRGB(rgb[0], rgb[1], rgb[2]); push(px + Math.cos(a) * .1, y, Math.sin(a) * .095, .006, col);
  }
  for (let i = 0; i < 4200; i++) {
    const t = rnd(), radius = .075 * (1 - t) + .005, a = rnd() * 6.283, tip = t > .92, bend = t * t * .06;
    if (tip) col.setRGB(.98, .97, .95); else col.setRGB(hat[0], hat[1], hat[2]);
    push(px + Math.cos(a) * radius + bend, .45 + t * .12 - bend * .3, Math.sin(a) * radius, .006, col);
  }
  for (let i = 0; i < 1800; i++) {
    const a = rnd() * 6.283; col.setRGB(.97, .96, .92); push(px + Math.cos(a) * .08, .452 + rr(-.012, .012), Math.sin(a) * .08, .007, col);
  }
}
