import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { ellipse, join, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A 153 m par 3 along a shallow valley. Play runs from a raised tee at the origin
// toward -z.
const pin: Point = [11, -156];
const approach: Point[] = [
  [-5, -66],
  [-6, -92],
  [2, -128],
];
const lobes: Ellipse[] = [
  { at: [5, -150], size: [12, 9], turn: 0.35 },
  { at: [14, -158], size: [9.5, 8], turn: -0.3 },
];
const line: Point[] = [
  [0, 8],
  [-4, -60],
  [2, -115],
  [10, -160],
];

const bounds: Shape = (x, z) => path(x, z, line) - 27 - 9 * wobble(x, z, 0.05);

const hills = (x: number, z: number) =>
  6 * noise(x * 0.012 + 5, z * 0.012 + 9) +
  1.8 * noise(x * 0.036, z * 0.036) +
  4 * smooth(0, 45, bounds(x, z)) -
  // A shallow valley keeps the green in sight from the tee.
  3 * smooth(-15, -55, z) * smooth(-150, -110, z) * smooth(-12, 12, -bounds(x, z));
const greenLevel = hills(...lobes[0].at) + 1.4;

export default golfHole({
  name: 'Valley',
  par: 3,
  seed: 'golf',
  area: { left: -75, right: 75, far: -210, near: 35 },
  tees: [
    { at: [0, -1], half: [4, 5], raise: 5.6, ease: 15 },
    { at: [-3, -17], half: [3.4, 3.4], raise: 2.6, ease: 7 },
  ],
  pin,
  land: hills,
  fairway: (x, z) => path(x, z, approach) - 12 + 5 * wobble(x, z, 0.06),
  green: (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6),
  // The green tilts toward the tee, with soft swells to read when putting.
  greenTop: (x, z) => greenLevel - 0.022 * (z + 153) + 0.9 * wobble(x, z, 0.09),
  bunkers: [
    {
      lobes: [
        { at: [-12.4, -141], size: [3.5, 3], turn: 0.4 },
        { at: [-11.6, -146.4], size: [3.8, 3.1], turn: 1.2 },
      ],
      target: [5, -150],
      depth: 0.75,
    },
    {
      lobes: [
        { at: [12.6, -138.8], size: [3.7, 3], turn: 0.2 },
        { at: [18.6, -140.2], size: [4.1, 3.4], turn: -0.2 },
      ],
      target: [14, -158],
      depth: 0.8,
    },
    {
      lobes: [
        { at: [28, -152], size: [3.3, 2.9], turn: 0.2 },
        { at: [29, -157.4], size: [3.7, 3], turn: 1.3 },
      ],
      target: [14, -158],
      depth: 0.7,
    },
    {
      lobes: [
        { at: [13.5, -93.4], size: [4, 3.3], turn: 0.9 },
        { at: [15.8, -97.3], size: [4.4, 3.6], turn: 0.7 },
      ],
      target: [11, -156],
      depth: 0.8,
    },
  ],
  bounds,
  trees: [
    [-19, 4],
    [12, 4],
    [-11, 4],
    [-15, -5],
    [22, -7],
    [15, -17],
    [18, -25],
    [-22, -29],
    [-12, -38],
    [-23, -38],
    [-15, -46],
    [18, -67],
    [23, -117],
    [34, -171],
    [26, -176],
    [18, -177],
    [18, -187],
  ],
  habits: ['round', 'vase', 'round', 'column', 'round'],
  views: [
    [[0.6, 5.5], 2.1, pin],
    [[-7, -78], 1.8, pin],
    [[-1, -141], 1.7, pin],
    [[21, -132.5], 1.9, [8, -154]],
    [[-6, -106], 17, [9, -154]],
  ],
});
