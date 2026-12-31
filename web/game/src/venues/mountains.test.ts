import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountains } from './mountains.ts';
import { smooth } from './shapes.ts';

const floor = (x: number, z: number) => 5 + 0.05 * z + 2 * Math.sin(x / 30);
const plan = {
  seed: 'test',
  at: [20, -100] as const,
  floor,
  rise: (x: number, z: number) => smooth(40, 150, Math.hypot(x - 20, z + 100)),
  peak: 250,
};
const land = mountains(plan);
// Points all over the range, off the grid.
const points = Array.from({ length: 4000 }, (_, i) => {
  const away = 850 * Math.sqrt((i + 0.5) / 4000);
  return [20 + away * Math.cos(i * 2.4), -100 + away * Math.sin(i * 2.4)] as const;
});

void test('the same seed grows the same mountains, and another seed others', () => {
  const again = mountains(plan),
    other = mountains({ ...plan, seed: 'other' });
  assert.ok(points.every(([x, z]) => again(x, z) === land(x, z)));
  assert.ok(points.some(([x, z]) => Math.abs(other(x, z) - land(x, z)) > 40));
});

void test('the hole keeps its own land, with no wall or moat around it', () => {
  for (const [x, z] of points) {
    const away = Math.hypot(x - 20, z + 100);
    if (away <= 40) assert.equal(land(x, z), floor(x, z));
    else if (away < 60) assert.ok(Math.abs(land(x, z) - floor(x, z)) < 14, `${x}, ${z}`);
  }
});

void test('summits stand about as high as asked', () => {
  const highest = Math.max(...points.map(([x, z]) => land(x, z) - floor(x, z)));
  assert.ok(highest > 180 && highest < 320, `${highest}`);
});

void test('the ground is smooth between the points of its grid', () => {
  for (const [x, z] of points) {
    const step = 0.005,
      here = land(x, z);
    const bend = land(x + step, z) - 2 * here + land(x - step, z);
    // The slope never turns by more than this over a few millimetres.
    assert.ok(Math.abs(bend) / step < 0.04, `${x}, ${z}: ${bend / step}`);
  }
});

void test('faces are steep and scree is not, as on real mountains', () => {
  const steep = points
    .filter(([x, z]) => Math.hypot(x - 20, z + 100) > 200)
    .map(([x, z]) => Math.hypot(land(x + 1, z) - land(x, z), land(x, z + 1) - land(x, z)))
    .sort((a, b) => a - b);
  const share = (from: number) => steep.filter((s) => s > from).length / steep.length;
  assert.ok(share(0.5) > 0.5, `${share(0.5)} above 0.5`);
  assert.ok(share(1.1) > 0.08 && share(1.1) < 0.6, `${share(1.1)} above 1.1`);
  assert.ok(share(2.6) < 0.05, `${share(2.6)} above 2.6`);
});
