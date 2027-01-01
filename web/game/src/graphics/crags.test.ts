import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BufferAttribute,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector3,
} from 'three';
import { crags } from './crags.ts';
import type { Venue } from './venue';

// A cliff along x = 0, between level ground and the bed of a deep bay.
function bay() {
  const venue: Venue = {
    area: { left: -30, right: 30, near: 20, far: -20 },
    height: (x) => Math.min(20, Math.max(-39, 20 - 15 * (x + 2))),
    surfaces: () => [9, 9, 9, 9],
    grass: () => 0,
    paint: '',
    trees: [],
    plants: [],
    water: { level: -30, look: 'sea' },
    rock: { edge: () => -1, scan: 'limestone', juts: () => 5.5 },
  };
  // The land as it is drawn, lit all over.
  const ground = new PlaneGeometry(60, 40, 60, 40).rotateX(-Math.PI / 2);
  const at = ground.getAttribute('position');
  for (let n = 0; n < at.count; n++) at.setY(n, venue.height(at.getX(n), at.getZ(n)));
  ground.computeVertexNormals();
  ground.setAttribute('landLight', new BufferAttribute(new Float32Array(2 * at.count).fill(1), 2));
  ground.userData.land = at.count;
  return { venue, ground };
}

void test('the height of broken rock is the height of what is drawn, over deep water too', () => {
  const { venue, ground } = bay();
  const scene = new Scene();
  const material = new MeshBasicMaterial({ side: DoubleSide });
  crags(scene, venue, material, new Vector3(0.6, 0.8, 0), ground);
  assert.ok(venue.top && scene.children.length);
  const down = new Raycaster(),
    misses: number[] = [];
  let overWater = 0;
  for (let x = -6; x < 8; x += 0.37)
    for (let z = -12; z < 12; z += 0.53) {
      down.set(new Vector3(x, 60, z), new Vector3(0, -1, 0));
      const [hit] = down.intersectObjects(scene.children);
      // Near an upright face, a hair to the side is a long way down.
      if (!hit?.face || hit.face.normal.y < 0.9 || !(hit.object instanceof Mesh)) continue;
      // The sea hides the foot of the rock, which is not built down to the bed.
      if (hit.point.y < -32.5) continue;
      if (venue.height(x, z) < -33 && hit.point.y > -30) overWater++;
      misses.push(Math.abs(venue.top(x, z) - hit.point.y));
    }
  misses.sort((a, b) => a - b);
  assert.ok(overWater > 20, `${overWater} places over deep water`);
  assert.ok(
    misses[Math.floor(0.9 * misses.length)] < 1,
    `${misses[Math.floor(0.9 * misses.length)]}`,
  );
});

void test('open water beside broken rock is as deep as its bed', () => {
  const { venue, ground } = bay();
  crags(new Scene(), venue, new MeshBasicMaterial(), new Vector3(0.6, 0.8, 0), ground);
  // Past the rock, but where the work on it still reached.
  for (let x = 10.5; x < 28; x += 0.37)
    for (let z = -12; z < 12; z += 0.53) assert.ok(venue.top!(x, z) < -38.9);
});

void test('broken rock shades the land beside it', () => {
  const { venue, ground } = bay();
  // Low behind the cliff.
  crags(new Scene(), venue, new MeshBasicMaterial(), new Vector3(-0.9, 0.43, 0), ground);
  const at = ground.getAttribute('position'),
    light = ground.getAttribute('landLight');
  let face = 0,
    shaded = 0;
  for (let n = 0; n < at.count; n++) {
    if (Math.abs(at.getZ(n)) > 12) continue;
    if (at.getX(n) < -12) assert.equal(light.getX(n), 1);
    if (at.getX(n) < 0 || at.getX(n) > 1) continue;
    face++;
    if (light.getX(n) < 0.1) shaded++;
  }
  assert.ok(shaded > 0.9 * face, `${shaded} of ${face}`);
});
