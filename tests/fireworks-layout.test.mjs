import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSpaceFireworks, SPACE_FIREWORKS_SCORE as S } from '../src/fireworks.js';

// Compare the main 70% of each burst in the score plane. Late tails may overlap
// the next chapter; this is not a camera-projection or all-visible-pixels test.
// A crackle belongs to the shell it decorates and may overlap that shell.
test('main burst windows occupy separate regions in the score plane', () => {
  const show = createSpaceFireworks({ scene: new THREE.Scene(), anchor: new THREE.Vector3() });
  const a = show.group.children[0].geometry.attributes;
  let idx = 0; const boxes = [];
  for (const e of S) {
    if (e.kind !== 'fan' && e.kind !== 'crackle') idx += 28;
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    // Main window: start .. start + 70% of life; later tails are excluded.
    for (let i = 0; i < e.count; i++) {
      const k = idx + i, life = a.aTiming.getY(k), drag = a.aTiming.getZ(k), g = a.aTiming.getW(k);
      for (const f of [.15, .35, .55, .7]) {
        const age = life * f, tr = (1 - Math.exp(-drag * age)) / drag;
        const x = a.position.getX(k) + a.aVelocity.getX(k) * tr, y = a.position.getY(k) + a.aVelocity.getY(k) * tr + .5 * g * age * age;
        minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
      }
    }
    idx += e.count;
    boxes.push({ id: e.id, kind: e.kind, t0: e.start, t1: e.start + e.life * .7, minx, maxx, miny, maxy, parent: e.id.replace(/-crackle$/, '') });
  }
  const out = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    if (A.parent === B.parent || A.parent === B.id || B.parent === A.id) continue;
    if (A.kind === 'crackle' && B.id.startsWith('finale') && A.id.startsWith('finale')) continue;
    if (A.t1 <= B.t0 || B.t1 <= A.t0) continue;
    const ox = Math.min(A.maxx, B.maxx) - Math.max(A.minx, B.minx), oy = Math.min(A.maxy, B.maxy) - Math.max(A.miny, B.miny);
    if (ox > 0 && oy > 0) out.push(`${A.id} x ${B.id}  overlap ${ox.toFixed(1)}x${oy.toFixed(1)}  t ${Math.max(A.t0,B.t0).toFixed(1)}-${Math.min(A.t1,B.t1).toFixed(1)}`);
  }
  show.dispose();
  assert.deepEqual(out, []);
});
