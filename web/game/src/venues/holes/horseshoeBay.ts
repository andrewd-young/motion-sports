import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { ellipse, join, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 4 bent around a bay. The green is 140 m from the tee straight across the
// water, or 252 m by land. Open sea lies behind both.
const pin: Point = [64, -32],
  bend: Point = [-1, -122];
const arc: Point[] = [
  [-72, -6],
  [-70, -48],
  [-52, -96],
  [-26, -118],
  [0, -126],
  [26, -121],
  [46, -106],
  [60, -80],
  [64, -50],
];
const lobes: Ellipse[] = [
  { at: [64, -32], size: [13, 11], turn: -0.4 },
  { at: [58, -41], size: [9, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);

const bay: Ellipse = { at: [-2, -30], size: [38, 50], turn: 0 };
const mouth: Point[] = [
  [-6, 20],
  [-10, 70],
];
// The coast swings inland on either side of the hole.
const coast = (x: number) => 32 - 14 * (1 - Math.exp(-(((x + 5) / 90) ** 2)));
const water: Shape = (x, z) =>
  Math.min(join(ellipse(x, z, bay), path(x, z, mouth) - 30, 22), coast(x) - z) +
  9 * wobble(x, z, 0.05);
const bounds: Shape = (x, z) =>
  Math.min(
    path(x, z, arc) - 40 + 12 * wobble(x, z, 0.03),
    ellipse(x, z, bay) - 6,
    // Everything along the shore is in play.
    Math.max(-24 - z, Math.abs(x) - 104) + 10 * wobble(x, z, 0.04),
  );

const land: Shape = (x, z) =>
  3.4 +
  7 * noise(x * 0.018 + 4, z * 0.018 + 8) +
  1.6 * noise(x * 0.054 + 4, z * 0.054) +
  // Wooded hills close in the far side.
  20 * smooth(0, 60, bounds(x, z)) * smooth(20, 120, Math.abs(x) * 0.6 - z);
const greenLevel = 5.6;

export default golfHole({
  name: 'Horseshoe Bay',
  par: 4,
  seed: 'horseshoe bay',
  area: { left: -120, right: 120, far: -195, near: 60 },
  tees: [{ at: [-72, 1], half: [4, 5], raise: 2.4, ease: 13 }],
  pin,
  routes: [
    { name: 'Around the bay', via: [bend] },
    { name: 'Over the water', via: [] },
  ],
  land,
  fairway: (x, z) => path(x, z, arc) - 15 + 5 * wobble(x, z, 0.06),
  green,
  // Tilts toward the bay, which both ways in come from.
  greenTop: (x, z) => greenLevel + 0.02 * (x - 62) + 0.8 * wobble(x, z, 0.09),
  bunkers: [
    {
      lobes: [
        { at: [22, -100], size: [6, 4.5], turn: -0.5 },
        { at: [29, -95], size: [5, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [-14, -152], size: [6, 4.2], turn: 0 },
        { at: [-5, -154], size: [5.5, 4], turn: 0 },
      ],
      target: bend,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [83, -36], size: [3.6, 4], turn: 0 },
        { at: [83.5, -42], size: [3.4, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.7,
    },
  ],
  bounds,
  trees: [
    [98, 14],
    [-51, 14],
    [-96, 11],
    [91, 10],
    [-105, 9],
    [69, 7],
    [-90, 6],
    [84, 5],
    [61, 4],
    [101, 4],
    [76, 4],
    [-104, 1],
    [95, -2],
    [-95, -4],
    [56, -4],
    [75, -4],
    [82, -10],
    [93, -10],
    [-92, -14],
    [-97, -33],
    [-91, -47],
    [91, -48],
    [-101, -48],
    [101, -50],
    [97, -57],
    [-98, -58],
    [86, -62],
    [96, -65],
    [96, -79],
    [-82, -80],
    [-76, -88],
    [-85, -93],
    [3, -97],
    [-78, -98],
    [69, -104],
    [-85, -105],
    [68, -112],
    [-66, -113],
    [85, -116],
    [75, -118],
    [-60, -123],
    [-70, -125],
    [-51, -125],
    [63, -126],
    [55, -127],
    [-64, -131],
    [-49, -134],
    [-41, -134],
    [58, -135],
    [-63, -141],
    [-39, -144],
    [-52, -145],
    [17, -146],
    [-46, -150],
  ],
  habits: ['round', 'vase', 'round', 'column', 'round'],
  water: { level: 0, edge: water, look: 'sea' },
  views: [
    [[-73, 5.5], 2.1, pin],
    [bend, 1.8, pin],
    [[-27, -78], 1.7, [-4, -40]],
    [[50, -56], 1.8, pin],
    [[-60, -140], 45, [10, -30]],
  ],
});
