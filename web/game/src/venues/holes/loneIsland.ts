import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 3 over a lake in the woods, 106 m from a knoll to an island that is little more
// than its green. A second island, short and right, is an easier target but leaves a
// pitch back over the water.
const pin: Point = [3, -128];
const lobes: Ellipse[] = [
  { at: [-3, -126], size: [12, 11], turn: 0 },
  { at: [9, -131], size: [11, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);

// Never so near the green that its bank would stand in the water.
const isle: Shape = (x, z) => {
  const g = green(x, z);
  return Math.min(
    g - 4.8,
    join(g - 5, ellipse(x, z, { at: [-14, -112], size: [9, 7], turn: 0 }), 6) +
      4 * wobble(x, -z, 0.1),
  );
};
const safe: Ellipse = { at: [46, -96], size: [25, 19], turn: -0.5 };
const safeIsle: Shape = (x, z) => ellipse(x, z, safe) + 3 * wobble(x, -z, 0.12);
const lake: Ellipse = { at: [2, -88], size: [78, 80], turn: 0 };
const shore: Shape = (x, z) => ellipse(x, z, lake) + 22 * wobble(x, -z, 0.035);
// The knoll with the tee runs out into the lake, and narrows.
const headland: Shape = (x, z) =>
  path(x, z, [
    [0, 40],
    [0, -25],
  ]) -
  mix(26, 11, Math.min(1, Math.max(0, (40 - z) / 65))) +
  5 * wobble(x, -z, 0.1);
const water: Shape = (x, z) => Math.max(shore(x, z), -isle(x, z), -safeIsle(x, z), -headland(x, z));
const bounds: Shape = (x, z) =>
  Math.min(
    shore(x, z) - 9,
    path(x, z, [
      [0, 6],
      [0, -24],
    ]) -
      17 +
      6 * wobble(x, -z, 0.08),
  );

const greenLevel = 2.6;
const land: Shape = (x, z) => {
  const rolling = 1.6 + 3 * noise(x * 0.03 + 8, 16 - z * 0.03) + noise(x * 0.09 + 8, -z * 0.09);
  // Wooded hills hold the lake, lower behind the tee.
  const hills =
    (13 + 16 * noise(x * 0.013 + 2, z * 0.013)) *
    smooth(8, 75, shore(x, z)) *
    mix(0.35, 1, smooth(10, -60, z));
  const knoll = 5.2 * Math.exp(-((x / 17) ** 2) - ((z - 10) / 38) ** 2);
  // The islands lie lower than the shore.
  const ashore = smooth(-20, -2, shore(x, z));
  return rolling * mix(0.45, 1, ashore) + knoll + 0.6 + hills;
};

export default golfHole({
  name: 'Lone Island',
  par: 3,
  seed: 'lone island',
  area: { left: -125, right: 129, far: -206, near: 54 },
  tees: [{ at: [0, -20], half: [4.5, 5.5], raise: 1.4, ease: 9 }],
  pin,
  routes: [{ name: 'Safe island', via: [[41, -93]] }],
  land,
  fairway: (x, z) => ellipse(x, z, { ...safe, size: [20, 14] }),
  green,
  // Tilts toward the tee, to hold a short iron.
  greenTop: (x, z) => greenLevel - 0.022 * (z + 128) + 0.7 * wobble(x, z, 0.09),
  greenEase: 5.5,
  bunkers: [
    {
      lobes: [
        { at: [-15, -111], size: [4.2, 2.9], turn: -0.5 },
        { at: [-19, -115], size: [2.7, 2.4], turn: 0 },
      ],
      target: pin,
      depth: 0.6,
    },
  ],
  bounds,
  trees: [
    [-5, 11],
    [-14, 8],
    [4, -3],
    [23, -7],
    [34, -8],
    [49, -8],
    [56, -11],
    [-57, -32],
    [72, -32],
    [71, -53],
    [87, -76],
    [87, -107],
    [-84, -111],
    [-60, -129],
    [44, -155],
    [34, -160],
  ],
  habits: ['round', 'column', 'round', 'vase', 'pine'],
  water: { level: 0, edge: water, look: 'lake', beach: 0, bank: 7, slope: 0.4, basin: true },
  // Boulders and ledges break up the banks.
  rock: {
    scan: 'cliff',
    edge: (x, z) => Math.abs(water(x, z)) - 0.2 - 6 * wobble(x, z, 0.16),
  },
  landmark: { kind: 'chalet', at: [-99, -152], yaw: 0.45 },
  gallery: [
    {
      along: [
        [-6, -169],
        [14, -172],
        [38, -165],
      ],
      rows: 3,
    },
  ],
  views: [
    [[0.5, -15], 2, pin],
    [[46, -92], 1.7, pin],
    [[-6, -118], 1.7, [30, -100]],
    [[-70, -60], 1.8, pin],
    [[40, -10], 45, [0, -110]],
  ],
});
