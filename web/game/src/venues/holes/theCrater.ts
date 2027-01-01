import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { mountains } from '../mountains.ts';
import { box, ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 4 along the rim of an old volcano to a green on an island in its lake, 287 m
// straight ahead. The left rim is wide. The right rim is thin, with sand below it, but
// leaves a shorter second shot. A drive lost in the lake comes back to the near rim.
const pin: Point = [12.5, -207.5],
  tee: Point = [0, 79],
  middle: Point = [0, -202.5],
  rim = 107.5;
const lobes: Ellipse[] = [
  { at: [10.5, -206.5], size: [14, 12], turn: -0.3 },
  { at: [18.5, -212.5], size: [9, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);

const outward: Shape = (x, z) => Math.hypot(x - middle[0], z - middle[1]);
// Radians either way from the far side of the crater.
const around: Shape = (x, z) => Math.abs(Math.atan2(x - middle[0], middle[1] - z));

const lakeLevel = 15;
const lake: Shape = (x, z) =>
  Math.max(
    ellipse(x, z, { at: [-5, -202.5], size: [70, 70], turn: 0 }) + 11 * wobble(x, -z, 0.04),
    // The island.
    7 - green(x, z) - 4 * wobble(x, z, 0.1),
  );

const halfWidth = (x: number) => mix(21, 11, smooth(-62, 62, x));
const fairway: Shape = (x, z) => {
  const a = around(x, z),
    half = halfWidth(x) * smooth(0.55, 1.2, a);
  const ring = Math.max(Math.abs(outward(x, z) - rim) - half, (1 - a) * 75);
  // And a mown collar around the green, for a shot the breeze carries.
  return Math.min(ring + 3.7 * wobble(x, -z, 0.056), green(x, z) - 3);
};
const bounds: Shape = (x, z) =>
  Math.min(
    ellipse(x, z, { at: middle, size: [152, 147], turn: 0 }),
    path(x, z, [
      [0, 87],
      [0, -75],
    ]) - mix(23, 62, smooth(87, -75, z)),
  ) +
  12 * wobble(x, -z, 0.024);
// Lava outside the grassy rim, and all the way down to the lake on the far side. It has run
// out in tongues over the plain.
const lava: Shape = (x, z) => {
  const r = outward(x, z);
  const flows = join(
    r - 190,
    path(x, z, [
      [0, 60],
      [0, -120],
    ]) - 80,
    40,
  );
  return Math.max(
    Math.min(130 - r, Math.max(100 * around(x, z) - 72, 77 - r)) + 15 * wobble(x, -z, 0.056),
    9 - box(x, z, tee, [4.5, 5.5]) + 6 * wobble(x, z, 0.1),
    flows + 46 * wobble(x, z, 0.022) + 14 * wobble(x, z, 0.09),
  );
};

const crease = (value: number) => 1 - Math.abs(2 * value - 1);
// Rain has cut gullies straight down the outside, joining on the way, and old flows of
// lava lie between them.
function flank(x: number, z: number, r: number) {
  const a = Math.atan2(x, middle[1] - z),
    bent = a + 0.12 * noise(x * 0.02, z * 0.02);
  // Read around a circle, so there is no seam.
  const c = Math.cos(bent),
    s = Math.sin(bent),
    down = smooth(rim + 14, 230, r) * smooth(420, 250, r);
  const gully =
    crease(noise(5.5 * c + 40, 5.5 * s + 40 + r * 0.002)) ** 3 +
    0.5 * crease(noise(13 * c + 20, 13 * s + 60 + r * 0.005)) ** 2;
  const flow = smooth(0.62, 0.7, noise(4 * c + 9, 4 * s + 9 + r * 0.004));
  return down * (3.5 * flow - 9 * gully);
}
const ropes: Shape = (x, z) =>
  1.6 * crease(noise(x * 0.07 + 4, z * 0.07)) ** 2 +
  0.7 * crease(noise(x * 0.21, z * 0.21 + 7)) ** 2;

const rimLevel = 29,
  plain = -6;
const cone: Shape = (x, z) => {
  const r = outward(x, z),
    a = around(x, z),
    back = smooth(1.05, 0.6, a);
  // It leans in a little, to show the lake.
  const top =
    rimLevel +
    1.6 * noise(x * 0.03 + 2, z * 0.03) -
    2.5 * smooth(2.5, 2.9, a) +
    0.035 * Math.min(12, Math.max(-20, r - rim));
  let y: number;
  if (r < rim + 14) {
    // The rim is level as far in as it is mown, then a bowl tips toward the lake.
    y = mix(lakeLevel + 1, top, smooth(68, rim - 1 - halfWidth(x), r));
  } else y = mix(top, plain, 1 - (1 - smooth(rim + 14, 330, r)) ** 1.5);
  // The far side never healed: a broken wall of crags, sheer toward the lake.
  if (back > 0) {
    const crag = crease(noise(x * 0.035 + 8, z * 0.035)) * 18 + crease(noise(x * 0.1, z * 0.1)) * 9;
    // Buttresses stand out of it, with ledges where one old flow lies on another.
    const out =
      r +
      11 * wobble(x, z, 0.05) +
      9 * crease(noise(x * 0.075 + 3, z * 0.075)) +
      3.5 * crease(noise(x * 0.2, z * 0.2 + 5));
    const step = out + 1.9 * Math.sin(out * 0.9 + 4 * noise(x * 0.03, z * 0.03));
    y += back * smooth(92, 116, step) * smooth(200, 122, r) * (10 + crag);
  }
  const wild = smooth(-1, 5, -lava(x, z));
  return y + flank(x, z, r) + wild * ropes(x, z);
};
// The tee stands on a small cone of its own, thrown up beside the big one.
const teeLevel = 38;
const floor: Shape = (x, z) => {
  const away = Math.hypot(x - tee[0], z - tee[1]);
  const y = cone(x, z);
  if (away > 110) return y;
  const side = teeLevel - 0.72 * Math.max(0, away - 7 + 4 * wobble(x, z, 0.08));
  return -join(-y, -side, 9);
};
const land = mountains({
  seed: 'the crater',
  at: middle,
  floor,
  // Other old volcanoes stand far off across the lava plain.
  rise: (x, z) => 0.9 * smooth(330, 620, outward(x, z)),
  peak: 150,
});

export default golfHole({
  name: 'The Crater',
  par: 4,
  seed: 'the crater',
  area: { left: -190, right: 190, far: -385, near: 123 },
  tees: [{ at: tee, half: [3.5, 4], raise: 0.6, ease: 8 }],
  pin,
  routes: [
    { name: 'Wide left rim', via: [[-97, -134]] },
    { name: 'Thin right rim', via: [[78, -133]] },
  ],
  land,
  fairway,
  green,
  // Tilts toward the tee, which both ways in come from.
  greenTop: (x, z) => 18.6 - 0.02 * (z + 207) + 0.8 * wobble(x, z, 0.09),
  greenEase: 9,
  bunkers: [
    {
      lobes: [
        { at: [67.5, -142.5], size: [6.8, 5.6], turn: 0 },
        { at: [75, -152.5], size: [5, 6.8], turn: 0 },
      ],
      target: [91, -145],
      depth: 0.9,
    },
    {
      lobes: [{ at: [81.5, -183.4], size: [6.3, 9.3], turn: 0.1 }],
      target: [106, -182],
      depth: 0.8,
    },
    { lobes: [{ at: [-1.5, -220.5], size: [7, 4], turn: -0.5 }], target: pin, depth: 0.7 },
  ],
  bounds,
  // Nothing but the trees in play has taken root in the lava.
  woods: () => 1,
  trees: [
    [-23.0, -73.0],
    [-13.0, -74.0],
    [21.0, -77.0],
    [-32.0, -78.0],
    [32.0, -80.0],
    [39.0, -85.0],
    [21.0, -117.0],
    [30.0, -120.0],
    [-103.0, -121.0],
    [25.0, -126.0],
    [-3.0, -126.0],
    [-10.0, -129.0],
    [12.0, -129.0],
    [4.0, -130.0],
    [-108.0, -130.0],
    [61.0, -134.0],
    [27.0, -134.0],
    [49.0, -140.0],
    [53.0, -151.0],
    [119.0, -173.0],
    [69.0, -177.0],
    [127.0, -177.0],
    [125.0, -185.0],
    [71.0, -186.0],
    [73.0, -194.0],
    [126.0, -196.0],
    [86.0, -198.0],
    [70.0, -203.0],
    [126.0, -205.0],
    [88.0, -207.0],
    [80.0, -207.0],
    [-78.0, -232.0],
    [81.0, -233.0],
    [67.0, -235.0],
    [-76.0, -240.0],
    [117.0, -240.0],
    [75.0, -242.0],
    [68.0, -247.0],
    [-73.0, -247.0],
    [77.0, -251.0],
    [-67.0, -252.0],
    [58.0, -253.0],
    [70.0, -255.0],
    [-57.0, -260.0],
    [55.0, -260.0],
    [105.0, -263.0],
    [-64.0, -263.0],
    [73.0, -264.0],
    [65.0, -267.0],
    [-32.0, -270.0],
    [-108.0, -271.0],
    [103.0, -272.0],
    [9.0, -274.0],
    [94.0, -275.0],
    [-98.0, -277.0],
    [-88.0, -284.0],
  ],
  habits: ['pine'],
  water: {
    level: lakeLevel,
    edge: lake,
    look: 'lake',
    beach: 0,
    bank: 9,
    slope: 0.55,
    basin: true,
  },
  rock: { edge: lava, steep: 1.1, scan: 'lava' },
  haze: 0.0007,
  time: 15 * 60 + 40,
  clouds: 0.31,
  cloudBase: 88,
  landmark: { kind: 'lookout', at: [141, -281], yaw: -0.4 },
  drop: { at: [0, -95], water: lake },
  views: [
    [[0, 82], 5, pin, 9],
    [[-91, -145], 1.8, pin],
    [[91, -145], 1.8, pin],
    [[8, -190], 1.8, [0, -330]],
    [[185, -235], 85, [-10, -215]],
  ],
});
