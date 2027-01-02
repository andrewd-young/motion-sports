import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 4 bent around a bay. The green is 286 m from the tee straight across the water,
// which only a player's hardest drive carries, even with the breeze behind it. By land it is
// a drive and a middle iron. Open sea lies behind both.
const pin: Point = [76, -32],
  bend: Point = [-4, -155];
const arc: Point[] = [
  [-208, -6],
  [-180, -54],
  [-140, -104],
  [-84, -143],
  [-6, -160],
  [35, -151],
  [60, -126],
  [73, -86],
  [76, -50],
];
const lobes: Ellipse[] = [
  { at: [76, -32], size: [13, 11], turn: -0.4 },
  { at: [70, -41], size: [9, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);

// Kept back from the green, to leave room for a slope down to the beach.
const bay: Ellipse = { at: [-40, -34], size: [91, 66], turn: 0 };
const mouth: Point[] = [
  [-40, 20],
  [-44, 70],
];
// The coast swings inland on either side of the hole.
const coast = (x: number) => 32 - 14 * (1 - Math.exp(-(((x + 45) / 150) ** 2)));
const water: Shape = (x, z) =>
  join(join(ellipse(x, z, bay), path(x, z, mouth) - 62, 22), coast(x) - z, 20) +
  9 * wobble(x, z, 0.05);
const bounds: Shape = (x, z) =>
  Math.min(
    path(x, z, arc) - 40 + 12 * wobble(x, z, 0.03),
    ellipse(x, z, bay) - 26,
    // Everything along the shore is in play, and the shallows, but not the open sea.
    Math.max(-24 - z, Math.abs(x + 61) - 184, z - coast(x) - 25) + 10 * wobble(x, z, 0.04),
  );

const greenLevel = 4.5;
const hills: Shape = (x, z) =>
  3.4 +
  7 * noise(x * 0.018 + 4, z * 0.018 + 8) +
  1.6 * noise(x * 0.054 + 4, z * 0.054) +
  // Wooded hills close in the far side, well back from the sea.
  20 *
    smooth(0, 60, bounds(x, z)) *
    smooth(20, 110, water(x, z)) *
    smooth(20, 120, Math.abs(x + 45) * 0.6 - z);
// They ease down toward the green, so it does not sit in a bowl.
const land: Shape = (x, z) => mix(greenLevel + 1, hills(x, z), smooth(0, 55, green(x, z)));

export default golfHole({
  name: 'Horseshoe Bay',
  par: 4,
  seed: 'horseshoe bay',
  area: { left: -264, right: 142, far: -228, near: 60 },
  tees: [{ at: [-208, 1], half: [4, 5], raise: 2.4, ease: 13 }],
  pin,
  routes: [{ name: 'Around the bay', via: [bend] }],
  land,
  fairway: (x, z) => path(x, z, arc) - 17 + 5 * wobble(x, z, 0.06),
  green,
  // Tilts toward the bay, which both ways in come from.
  greenTop: (x, z) => greenLevel + 0.02 * (x - 74) + 0.8 * wobble(x, z, 0.09),
  bunkers: [
    {
      lobes: [
        { at: [20, -119], size: [6, 4.5], turn: -0.5 },
        { at: [29, -114], size: [5, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [-21, -187], size: [6, 4.2], turn: 0 },
        { at: [-9, -189], size: [5.5, 4], turn: 0 },
      ],
      target: bend,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [95, -36], size: [3.6, 4], turn: 0 },
        { at: [95.5, -42], size: [3.4, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.7,
    },
  ],
  bounds,
  trees: [
    [116, 12],
    [-158, 12],
    [-236, 11],
    [107, 10],
    [-250, 9],
    [81, 7],
    [-226, 6],
    [99, 5],
    [72, 4],
    [119, 4],
    [90, 4],
    [-251, 1],
    [112, -2],
    [-234, -4],
    [66, -4],
    [88, -4],
    [97, -10],
    [110, -10],
    [-229, -14],
    [-213, -33],
    [-215, -46],
    [107, -48],
    [-221, -48],
    [116, -51],
    [114, -57],
    [-216, -58],
    [101, -62],
    [113, -66],
    [113, -87],
    [-187, -88],
    [-176, -100],
    [-191, -108],
    [-10, -113],
    [-179, -115],
    [86, -126],
    [-191, -125],
    [80, -136],
    [-153, -137],
    [96, -138],
    [88, -144],
    [-138, -152],
    [-163, -155],
    [-117, -155],
    [74, -156],
    [65, -158],
    [-149, -163],
    [-113, -168],
    [-94, -168],
    [68, -169],
    [-143, -175],
    [-90, -183],
    [-119, -184],
    [10, -185],
    [-105, -191],
  ],
  // Palms along the shore give way to broadleaf woods inland.
  habits: (x, z) =>
    water(x, z) + 26 * wobble(x, z, 0.21) < 34
      ? ['palm']
      : ['round', 'vase', 'round', 'column', 'round'],
  water: { level: 0, edge: water, look: 'sea' },
  // Sunset over the sea, just right of the line to the green.
  time: 19 * 60 + 25,
  sunTurn: -115,
  haze: 0.00065,
  clouds: 0.16,
  landmark: { kind: 'sailboat', at: [-55, 12], yaw: -1.22 },
  gallery: [
    // Ahead of the tee on the right, then behind the green.
    {
      along: [
        [-173, 8],
        [-157, 3],
      ],
      rows: 2,
    },
    {
      along: [
        [63, -14],
        [80, -13],
        [92, -22],
      ],
      rows: 3,
    },
  ],
  views: [
    [[-209, 5.5], 2.1, pin],
    [bend, 1.8, pin],
    [[-60, -112], 1.7, [-20, -50]],
    [[62, -56], 1.8, pin],
    [[-130, -160], 45, [-10, -30]],
  ],
});
