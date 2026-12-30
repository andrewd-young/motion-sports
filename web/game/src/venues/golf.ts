import type { Plant } from '../graphics/plants';
import { noise, random } from '../graphics/random';
import type { Habit, Tree } from '../graphics/trees';
import type { Venue } from '../graphics/venue';
import paint from './golf.glsl?raw';

// A 155 m par 3. Play runs from a raised tee at the origin toward -z.
export type Point = readonly [x: number, z: number];
export const tee: Point = [0, 0];
export const pin: Point = [11, -156];

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Signed distances in metres, negative inside. Ellipses are close enough near the edge.
interface Ellipse {
  at: Point;
  size: Point;
  turn: number;
}
function ellipse(x: number, z: number, { at, size, turn }: Ellipse) {
  const dx = x - at[0],
    dz = z - at[1],
    c = Math.cos(turn),
    s = Math.sin(turn);
  const u = (dx * c + dz * s) / size[0],
    v = (dz * c - dx * s) / size[1];
  return (Math.hypot(u, v) - 1) * Math.min(size[0], size[1]);
}
function box(x: number, z: number, at: Point, half: Point) {
  const dx = Math.abs(x - at[0]) - half[0] + 1,
    dz = Math.abs(z - at[1]) - half[1] + 1;
  return Math.hypot(Math.max(0, dx), Math.max(0, dz)) + Math.min(0, Math.max(dx, dz)) - 1;
}
function path(x: number, z: number, points: Point[]) {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      dx = points[i][0] - ax,
      dz = points[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return nearest;
}
// Join two shapes with a rounded waist.
function join(a: number, b: number, round: number) {
  const t = Math.min(1, Math.max(0, 0.5 + (b - a) / (2 * round)));
  return mix(b, a, t) - round * t * (1 - t);
}

const tees: { at: Point; half: Point }[] = [
  { at: [0, 1], half: [4, 5] },
  { at: [-3, -17], half: [3.4, 3.4] },
];
const approach: Point[] = [
  [-5, -66],
  [-6, -92],
  [2, -128],
];
const lobes: Ellipse[] = [
  { at: [5, -150], size: [12, 9], turn: 0.35 },
  { at: [14, -158], size: [9.5, 8], turn: -0.3 },
];
const bunkers: Ellipse[] = [
  { at: [-11, -144], size: [6.2, 3.6], turn: 1.1 },
  { at: [16, -140], size: [6.6, 3.7], turn: 0.25 },
  { at: [28.5, -155], size: [5.6, 3.2], turn: 1.35 },
  { at: [15, -96], size: [7, 4], turn: 1 },
];
const line: Point[] = [
  [0, 8],
  [-4, -60],
  [2, -115],
  [10, -160],
];

const green = (x: number, z: number) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);
const teeEdge = (x: number, z: number) =>
  Math.min(...tees.map(({ at, half }) => box(x, z, at, half)));
const wobble = (x: number, z: number, scale: number) => noise(x * scale + 31, z * scale + 17) - 0.5;
const sand = (x: number, z: number) =>
  Math.min(...bunkers.map((b) => ellipse(x, z, b))) + 1.6 * wobble(x, z, 0.3);
const fairway = (x: number, z: number) =>
  Math.min(teeEdge(x, z), path(x, z, approach) - 12 + 5 * wobble(x, z, 0.06));
const open = (x: number, z: number) => 27 - path(x, z, line) + 9 * wobble(x, z, 0.05);

// The hills alone, before tees, green and bunkers are shaped into them.
const hills = (x: number, z: number) =>
  6 * noise(x * 0.012 + 5, z * 0.012 + 9) +
  1.8 * noise(x * 0.036, z * 0.036) +
  4 * smooth(0, 45, -open(x, z)) -
  // A shallow valley keeps the green in sight from the tee.
  3 * smooth(-15, -55, z) * smooth(-150, -110, z) * smooth(-12, 12, open(x, z));
const teeLevels = tees.map(({ at }, i) => hills(...at) + (i ? 2.6 : 5.6));
const greenLevel = hills(...lobes[0].at) + 1.4;

function height(x: number, z: number) {
  let y = hills(x, z);
  tees.forEach(({ at, half }, i) => {
    y = mix(teeLevels[i], y, smooth(0.6, i ? 7 : 15, box(x, z, at, half)));
  });
  // The green tilts toward the tee, with soft swells to read when putting.
  const g = green(x, z);
  if (g < 16) {
    const surface = greenLevel - 0.022 * (z + 153) + 0.9 * wobble(x, z, 0.09);
    y = mix(surface, y, smooth(1.5, 16, g));
  }
  // Scoop each bunker out below a raised lip.
  const s = sand(x, z);
  if (s < 5) y += 0.4 * Math.exp(-((s - 0.7) ** 2) / 1.3) - 1.25 * smooth(0.1, -2.6, s);
  return y;
}

function grass(x: number, z: number) {
  if (sand(x, z) < 0.35) return 0;
  const mown = Math.min(fairway(x, z), green(x, z) - 1.2);
  return mown < 2.4 ? 0 : mix(0.72, 1, smooth(3, 9, mown));
}

function trees() {
  const rand = random('golf trees');
  const habits: Habit[] = ['round', 'vase', 'round', 'column', 'round'];
  const result: Tree[] = [];
  for (let i = 0; i < 3000 && result.length < 130; i++) {
    const x = (rand() - 0.5) * 150,
      z = 34 - rand() * 262;
    // Leave the woods' edge ragged, and thin them out behind the tee.
    const depth = -open(x, z);
    if (depth < 1 || depth > 46 || (z > 8 && Math.abs(x) < 20)) continue;
    if (result.some((t) => Math.hypot(t.x - x, t.z - z) < 7.5)) continue;
    result.push({
      x,
      z,
      radius: 2.7 + 2 * rand(),
      habit: habits[Math.floor(rand() * habits.length)],
    });
  }
  return result;
}

function plants() {
  const rand = random('golf plants');
  const result: Plant[] = [];
  for (let i = 0; i < 9000; i++) {
    const x = (rand() - 0.5) * 120,
      z = 25 - rand() * 215;
    const depth = -open(x, z);
    if (depth < -7 || depth > 26 || Math.min(fairway(x, z), green(x, z), sand(x, z)) < 5) continue;
    // Golden grass drifts along the edge of the woods, with ferns in the shade.
    const drift = noise(x * 0.09 + 3, z * 0.09);
    const woods = depth > 5;
    if (drift < (woods ? 0.55 : 0.6)) continue;
    const size = 0.75 + 0.6 * rand();
    const kind = woods ? 'fern' : drift > 0.8 ? 'goldenrod' : rand() < 0.75 ? 'bent' : 'sedge';
    result.push({
      kind,
      x,
      z,
      yaw: rand() * 6.28,
      scale: [size, size * (0.8 + 0.4 * rand()), size],
    });
  }
  return result;
}

export const golf: Venue = {
  area: { left: -75, right: 75, far: -210, near: 35 },
  height,
  surfaces: (x, z) => [fairway(x, z), green(x, z), sand(x, z), open(x, z)],
  grass,
  trees: trees(),
  plants: plants(),
  paint,
};
