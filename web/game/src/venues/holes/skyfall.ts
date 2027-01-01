import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { mountains } from '../mountains.ts';
import { curve, ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A 162 m par 3 off a ledge on a mountain. The ball drops 59 m to a green in the valley,
// past a cliff, a line of pines and a creek.
const pin: Point = [8, -134];
const lobes: Ellipse[] = [
  { at: [4, -132], size: [14, 11], turn: 0.3 },
  { at: [14, -139], size: [10, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 7);

const pools: Ellipse[] = [
  { at: [-37, -104], size: [15, 11], turn: -0.4 },
  { at: [-28, -92], size: [9, 8], turn: 0 },
];
const pool: Shape = (x, z) =>
  join(ellipse(x, z, pools[0]), ellipse(x, z, pools[1]), 8) + 4 * wobble(x, -z, 0.09);
const poolLevel = 4.6;
// Out of the pool, across the front of the green and away down the valley.
const creek = curve(
  [
    [-28, -92],
    [-4, -82],
    [22, -86],
    [44, -72],
    [160, -44],
    [300, -60],
    [440, -10],
    [600, -30],
  ],
  4,
);

const line: Point[] = [
  [-14, 34],
  [-6, -80],
];
// Wider in the valley than on the ledge.
const bounds: Shape = (x, z) =>
  Math.min(
    ellipse(x, z, { at: [0, -118], size: [56, 48], turn: 0 }),
    path(x, z, line) - mix(16, 42, Math.min(1, Math.max(0, (34 - z) / 114))),
  ) +
  10 * wobble(x, -z, 0.05);

const greenLevel = 7.5;
// How far the valley has sunk, from 1 up on the ledge to 0. Buttresses and gullies break
// the face, which stands on a slope of fallen rock.
function drop(x: number, z: number, edge: number) {
  const buttress = 1 - Math.abs(2 * noise(x * 0.09 + 5, z * 0.05) - 1),
    rib = 1 - Math.abs(2 * noise(x * 0.27, z * 0.19 + 9) - 1);
  const past = edge - z + 9 * buttress + 2.5 * rib - 6;
  // The ledges in it follow the beds of the rock.
  const step = past + 2.2 * Math.sin(past * 0.75 + 3 * noise(x * 0.05, 3));
  return 1 - 0.8 * smooth(0, 15, step) - 0.2 * smooth(8, 34, past);
}
// It starts further back on the side with a bunker.
const bankFrom = (x: number) => mix(-153, -136, smooth(0, 16, x));
const floor: Shape = (x, z) => {
  const valley = 5.5 + 3 * noise(x * 0.03 + 5, z * 0.03 + 5) + 0.8 * noise(x * 0.09, z * 0.09);
  return (
    mix(greenLevel - 1, valley, smooth(0, 30, green(x, z))) +
    // A bank behind the green stops a ball that runs on.
    11 * smooth(0, 20, green(x, z)) * smooth(60, 24, green(x, z)) * smooth(0, 12, bankFrom(x) - z) +
    // Down from the tee to a shelf of pines, then over the edge.
    12 * drop(x, z * 1.2, 26) +
    (38 + 0.35 * Math.min(24, Math.max(-14, z))) * drop(x, z, -14)
  );
};

const opening: Point[] = [
  [10, -230],
  [40, -400],
  [-120, -640],
];
const creekGap: Shape = (x, z) => path(x, z, creek);
const summit = (x: number, z: number, [sx, sz]: Point, wide: number) =>
  Math.exp(-((x - sx) ** 2 + (z - sz) ** 2) / wide ** 2);
const land = mountains({
  seed: 'skyfall',
  at: [0, -100],
  floor,
  // The creek keeps its way out open.
  rise: (x, z) =>
    smooth(2, 110, bounds(x, z)) *
      mix(0.12, 1, smooth(10, 110, creekGap(x, z))) *
      // The ledge is part of a bigger mountain. Ahead the valley bends away between steep
      // walls, below the tallest peaks.
      (1 +
        6 * summit(x, z, [10, 170], 100) +
        3 * summit(x, z, [-190, -300], 90) +
        3 * summit(x, z, [240, -330], 100) +
        2 * summit(x, z, [20, -600], 130)) *
      (1 - 0.7 * smooth(110, 30, path(x, z, opening))) -
    0.001,
  peak: 320,
});

export default golfHole({
  name: 'Skyfall',
  par: 3,
  seed: 'skyfall',
  area: { left: -130, right: 130, far: -220, near: 60 },
  tees: [{ at: [-14, 26], half: [3.5, 3], raise: 1.2, ease: 3 }],
  pin,
  land,
  // In front of the green, and past it on the side the breeze blows to.
  fairway: (x, z) =>
    Math.min(
      path(x, z, [
        [-2, -112],
        [6, -122],
      ]) -
        12.5 +
        4 * wobble(x, -z, 0.08),
      ellipse(x, z, { at: [19.5, -147], size: [6.5, 6.5], turn: 0 }) + 2 * wobble(x, z, 0.1),
    ),
  green,
  // Tilts toward the tee, to hold a ball that falls so steeply.
  greenTop: (x, z) => greenLevel - 0.02 * (z + 134) + 0.8 * wobble(x, z, 0.09),
  greenEase: 9,
  bunkers: [
    {
      lobes: [
        { at: [26, -124], size: [5, 4], turn: -0.7 },
        { at: [29, -131], size: [4, 5], turn: 0 },
      ],
      target: pin,
      depth: 0.8,
    },
    {
      lobes: [
        { at: [-14, -141], size: [4, 6], turn: -0.3 },
        { at: [-9, -149], size: [5, 4], turn: -0.4 },
      ],
      target: pin,
      depth: 0.8,
    },
  ],
  bounds,
  trees: [
    [3.0, 25.0],
    [2.0, 7.0],
    [-30.0, 4.0],
    [7.0, 1.0],
    [-24.0, -2.0],
    [8.0, -8.0],
    [-17.0, -51.0],
    [-30.0, -52.0],
    [10.0, -53.0],
    [22.0, -55.0],
    [-23.0, -56.0],
    [-30.0, -63.0],
    [-18.0, -68.0],
    [-32.0, -75.0],
    [12.0, -75.0],
    [28.0, -92.0],
    [35.0, -99.0],
    [54.0, -107.0],
    [51.0, -114.0],
    [35.0, -121.0],
    [55.0, -121.0],
    [44.0, -121.0],
    [-51.0, -124.0],
    [50.0, -127.0],
    [-45.0, -135.0],
    [-30.0, -136.0],
    [37.0, -136.0],
    [-35.0, -144.0],
    [-43.0, -144.0],
    [-27.0, -145.0],
    [29.0, -151.0],
    [0.0, -160.0],
    [-11.0, -160.0],
    [-25.0, -161.0],
  ],
  habits: ['pine'],
  water: {
    level: poolLevel,
    edge: pool,
    look: 'lake',
    beach: 0,
    bank: 9,
    slope: 0.35,
    basin: true,
  },
  streams: [
    {
      course: creek.map(([x, z], i) => [x, poolLevel - 0.02 - i * 0.07, z, i < 12 ? 6 : 7]),
    },
  ],
  rock: { scan: 'cliff' },
  snow: 74,
  haze: 0.0005,
  time: 8 * 60,
  clouds: 0.235,
  cloudBase: 84,
  landmark: { kind: 'chalet', at: [-78, -140], yaw: 0.44 },
  views: [
    [[-14.6, 28], 4.5, pin, 29],
    [[-2, -108], 1.7, pin],
    [[16, -150], 1.8, [-14, 24]],
    [[30, -70], 1.8, [-37, -104]],
    [[70, -170], 60, [-20, -40]],
  ],
});
