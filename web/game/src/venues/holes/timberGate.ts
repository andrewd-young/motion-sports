import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { curve, ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 4 through a conifer forest. The drive goes between two giant trees, 26 m apart
// and most of the way to where it lands. A middle iron then carries the river.
// Coarse enough to be quick to measure from, and still smooth at this size.
const bend = (points: readonly Point[]) => curve(points, 3);
const pin: Point = [58.5, -250.4],
  tee: Point = [104.1, 65.5],
  landing: Point = [-39.8, -131];
const lane = bend([
  [46.8, -32.8],
  [11.7, -77.2],
  [-32.8, -124],
  [-51, -156],
  [-46, -164],
]);
const apron: Point[] = [
  [34.1, -221.9],
  [50.5, -238.4],
];
const lobes: Ellipse[] = [
  { at: [54.5, -248.4], size: [14, 11], turn: -0.5 },
  { at: [64.5, -255.4], size: [10, 10], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 7);

const greenLevel = 8.6,
  riverLevel = 2.4;
const course = bend([
  [-420, -330],
  [-198.9, -239.8],
  [-93.6, -201.2],
  [-11.4, -196.8],
  [58.5, -189.5],
  [117, -138.1],
  [198.9, -121.7],
  [420, -150],
]);
const river: Shape = (x, z) => path(x, z, course) - 11 + 6 * wobble(x, -z, 0.051);
const play = bend([
  [104.1, 73.5],
  [51.5, -7],
  [9.4, -72.5],
  [-46.8, -142.7],
  [-11.4, -196.8],
  [48.5, -244.4],
  [60.5, -258.4],
]);
const bounds: Shape = (x, z) => path(x, z, play) - 42 + 15 * wobble(x, -z, 0.034);

const land: Shape = (x, z) => {
  // The river has cut a valley, which the hills stand back from.
  const valley = river(x, z),
    hills = 12 * noise(x * 0.012 + 2, 4 - z * 0.012) + 3 * noise(x * 0.036 + 2, -z * 0.036),
    // A wooded ridge closes in both sides. Trees cover the face of it that shows.
    out = bounds(x, z),
    forest =
      20 * smooth(4, 45, out) * smooth(150, 55, out) * smooth(130, 70, z) * smooth(20, 110, valley);
  const slopes = mix(riverLevel + 1.6, 4 + hills + forest, smooth(4, 60, valley));
  // They ease down toward the green, so the shot over the river can see it.
  return mix(greenLevel - 0.6, slopes, smooth(0, 42, green(x, z)));
};

export default golfHole({
  name: 'Timber Gate',
  par: 4,
  seed: 'timber gate',
  area: { left: -150, right: 166, far: -318, near: 135 },
  tees: [{ at: tee, half: [4.5, 5.5], raise: 3, ease: 13 }],
  pin,
  routes: [{ name: 'Through the gate', via: [landing] }],
  land,
  // Widens toward the landing. A short apron leads up to the green.
  fairway: (x, z) => {
    const mown =
      Math.min(path(x, z, lane) - mix(10.5, 18, smooth(-33, -159, z)), path(x, z, apron) - 12) +
      6 * wobble(x, -z, 0.051);
    return mown < 6 ? Math.max(mown, 6 - river(x, z)) : mown;
  },
  green,
  // Tilts toward the river, where the shot comes from.
  greenTop: (x, z) => greenLevel - 0.02 * (z + 250) + 0.8 * wobble(x, z, 0.09),
  bunkers: [
    {
      lobes: [
        { at: [36.5, -258.4], size: [6, 4.5], turn: -1 },
        { at: [32.5, -250.4], size: [5, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [74.5, -236.4], size: [6, 4.5], turn: 0.5 },
        { at: [81.5, -242.4], size: [5, 4], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    {
      lobes: [{ at: [-70.2, -138.1], size: [5.8, 9.4], turn: 0.3 }],
      target: pin,
      depth: 0.8,
    },
  ],
  bounds,
  trees: [
    [113, 92],
    [58, 66],
    [65, 62],
    [56, 56],
    [46, 55],
    [70, 49],
    [43, 47],
    [51, 45],
    [58, 41],
    [70, 41],
    [58, 29],
    [39, 12],
    [47, 10],
    [32, 8],
    [81, 2],
    [43, 1],
    [19, 1],
    [31, 0],
    [10, -2],
    [85, -9],
    [33, -12],
    [15, -14],
    [25, -14],
    [90, -19],
    [75, -22],
    [20, -23],
    [63, -33],
    [63, -47],
    [-1, -53],
    [47, -78],
    [-37, -99],
    [-51, -102],
    [-52, -113],
    [-71, -114],
    [-64, -123],
    [-77, -164],
    [-30, -180],
    [-6, -213],
    [4, -215],
    [59, -216],
    [-12, -219],
    [-3, -221],
    [-47, -221],
    [65, -224],
    [18, -224],
    [5, -225],
    [-5, -238],
    [10, -244],
    [-3, -248],
    [85, -253],
    [2, -254],
    [40, -270],
    [80, -274],
    [88, -274],
    [29, -277],
    [37, -279],
    [86, -283],
    [68, -289],
    [53, -291],
    [45, -291],
  ],
  giants: [
    { x: 2.3, z: -88.8, radius: 7.2, height: 39, habit: 'pine' },
    { x: -17.5, z: -71.4, radius: 7.6, height: 40, habit: 'pine' },
  ],
  habits: ['pine'],
  spacing: 5.4,
  deep: 42,
  woodland: 'needles',
  water: {
    level: riverLevel,
    edge: river,
    look: 'river',
    beach: 0,
    bank: 9,
    slope: 0.3,
    basin: true,
  },
  time: 16 * 60 + 35,
  haze: 0.00085,
  landmark: { kind: 'chalet', at: [83, -193], yaw: -0.55 },
  gallery: [
    {
      along: [
        [56, -268],
        [72, -267],
        [80, -258],
      ],
      rows: 2,
    },
  ],
  views: [
    [[105, 72], 2.1, landing],
    [[34, -40], 1.8, [-4, -82]],
    [landing, 1.8, pin],
    [[38, -224], 1.8, pin],
    [[130, 40], 60, [-10, -130]],
  ],
});
