import type { Stream } from '../../graphics/venue';
import { golfHole } from '../golfHole.ts';
import { mountains } from '../mountains.ts';
import { curve, ellipse, join, mix, path, smooth, streamShape, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// The last hole, a par 5 up three terraces of a mountain valley. A river comes down
// beside it, falling where the terraces do, and has to be crossed once. The green is an
// island in a lake at the top, 31 m above the tee, on a cliff between two waterfalls.
const pin: Point = [-40.8, -381.6],
  tee: Point = [100.8, 91.2],
  first: Point = [-14.4, -100.8],
  second: Point = [38, -252.4];

// The land on each terrace, and the lake and pool.
const terraces = [7.6, 17, 27.4, 41.4],
  lakeLevel = 40,
  poolLevel = 24.5;

const lobes: Ellipse[] = [
  { at: [-42.8, -380.6], size: [14, 12], turn: 0 },
  { at: [-32.8, -386.6], size: [10, 9], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 6);
// Never so near the green that its bank would stand in the water.
const isle: Shape = (x, z) => {
  const g = green(x, z);
  return Math.min(
    g - 6,
    join(g - 7, ellipse(x, z, { at: [-40.8, -363.6], size: [13, 10], turn: 0 }), 8) +
      3 * wobble(x + 6.8, -z - 63.6, 0.1),
  );
};
const lake: Shape = (x, z) =>
  Math.max(
    join(
      ellipse(x, z, { at: [-42.8, -410], size: [50, 27], turn: 0 }),
      ellipse(x, z, { at: [-40.8, -377.6], size: [41, 26], turn: 0 }),
      16,
    ) +
      7 * wobble(x + 6.8, -z - 63.6, 0.05),
    -isle(x, z),
  );

// From the pool under the falls, around the far side of the upper terrace, down to the
// middle one and across it, then down again and away along the valley.
const river: Stream = {
  course: [
    [-10, poolLevel, -306, 26],
    [-22, poolLevel, -307, 38],
    [-42, poolLevel, -308, 42],
    [-60, poolLevel, -306, 40],
    [-76, poolLevel - 0.02, -298, 28],
    [-90, poolLevel - 0.1, -282, 20],
    [-99, poolLevel - 0.2, -262, 19],
    [-101, poolLevel - 0.35, -240, 18],
    [-97, poolLevel - 0.5, -218, 18],
    [-90, poolLevel - 0.7, -202, 16],
    [-84, poolLevel - 1, -193, 15],
    [-81.5, 18.6, -189.5, 14],
    [-78, 18.4, -185, 15],
    [-75.5, 14.3, -181.5, 16],
    [-68, 14.1, -175, 19],
    [-48, 13.9, -167, 19],
    [-24, 13.75, -160.8, 19],
    [14, 13.6, -156, 19],
    [40, 13.5, -150.5, 19],
    [64, 13.35, -141, 19],
    [90, 13.2, -122, 19],
    [115, 13.05, -100.8, 19],
    [134, 12.8, -82, 17],
    [143, 12.4, -73, 15],
    [146, 9, -70, 14],
    [150.5, 8.7, -65.5, 15],
    [153.5, 4.9, -62, 16],
    [161, 4.7, -54, 19],
    [178, 4.4, -34, 19],
    [189, 4.2, -8, 19],
    [194, 4, 30, 20],
    [196, 3.7, 80, 22],
    [190, 3.3, 130, 26],
    [150, 3, 200, 30],
    [120, 2.6, 300, 36],
  ],
};
// The west outlet crosses a shelf before dropping again. The wider east
// outlet cuts straight through the rim, further back in the cliff.
const west: Stream = {
  course: [
    [-70, lakeLevel, -366, 11],
    [-69, lakeLevel, -354, 9],
    [-68, 39.6, -348, 8],
    [-67, 32.8, -345, 8.5],
    [-66, 32.1, -342, 10],
    [-65, 31.6, -339, 9],
    [-64, 24.9, -336, 10],
    [-63, 24.6, -333, 13],
    [-62, poolLevel, -320, 24],
  ],
};
const east: Stream = {
  course: [
    [-14, lakeLevel, -366, 12],
    [-15, lakeLevel, -356, 12],
    [-16, 39.6, -352, 11],
    [-16.5, 38.1, -350, 11.5],
    [-18, 25, -345, 13],
    [-18.5, 24.65, -342, 14],
    [-20, poolLevel, -320, 24],
  ],
};
const streams = [river, west, east];
// Metres to its bank: near it, for the turf, and further off, for the mountains.
const bank = streamShape(river, 48),
  farBank = streamShape(river, 104);

const lanes = [
    curve(
      [
        [55.2, -45.6],
        [-7.2, -93.6],
        [-48, -117.6],
      ],
      4,
    ),
    curve(
      [
        [40.8, -189.6],
        [50.4, -235.2],
        [26.4, -278.4],
      ],
      4,
    ),
  ],
  middle = curve(
    [
      [100.8, 101],
      [-4.8, -93.6],
      [33.6, -228],
      [-40.8, -393.6],
    ],
    4,
  );
const lane: Shape = (x, z) => Math.min(path(x, z, lanes[0]), path(x, z, lanes[1])) - 20.4;
const fairway: Shape = (x, z) =>
  Math.max(lane(x, z) + 8.4 * wobble(x, -z, 0.042), 6 - bank(x, z).edge);
const bounds: Shape = (x, z) => path(x, z, middle) - 72 + 16.8 * wobble(x, -z, 0.025);

// Two offset beds of rock. The lower one runs out into the plunge pool,
// while the upper one breaks into separate spurs along the skyline.
const escarpment: Shape = (x, z) => {
  const winds = 26 * wobble(x, -z, 0.021) * smooth(42, 90, Math.abs(x + 42));
  const depth = -z + winds + 2.4 * wobble(x, -z, 0.09);
  const local = smooth(73, 49, Math.abs(x + 42)) * smooth(318, 333, -z) * smooth(366, 352, -z);
  const face = smooth(343, 350, depth);
  if (!local) return face;

  const u = x + 0.24 * (z + 345) + 3 * wobble(x, z, 0.16);
  const spur = (at: number, width: number) => smooth(width, 0, Math.abs(u - at));
  const toe = 14 * spur(-83, 23) + 17 * spur(-40, 23) + 10 * spur(4, 19);
  const crown = 11 * spur(-90, 19) + 7 * spur(-53, 10) + 13 * spur(-37, 13) + 9 * spur(-1, 12);
  const lower = smooth(339, 345, depth + toe + 4 * wobble(x, z, 0.13));
  const upper = smooth(347, 352, depth + crown);
  // Let the shelf pinch out on the flanks and climb into the central spur.
  const split =
    0.39 +
    0.28 * spur(-35, 10) +
    0.2 * spur(-91, 8) -
    0.23 * spur(6, 12) +
    0.26 * wobble(x, z, 0.1);
  const crest = 0.3 * spur(-85, 14) + 0.39 * spur(-39, 8) + 0.21 * spur(-5, 9);
  return mix(face, split * lower + (1 - split + crest) * upper, local);
};

// Cliffs stand between the terraces, except where a fairway climbs one.
const valley: Shape = (x, z) => {
  const along = -z + 12 * wobble(x, -z, 0.03) + 5 * wobble(x, -z, 0.11),
    open = smooth(24, 2, lane(x, z));
  const climb = (at: number, half: number) => smooth(at - half, at + half, along);
  const beside = smooth(4, 48, bank(x, z).edge);
  const cliff = escarpment(x, z);
  return (
    terraces[0] +
    (terraces[1] - terraces[0]) * climb(57, mix(6, 15, open)) +
    (terraces[2] - terraces[1]) * climb(182, mix(5.5, 15, open)) +
    (terraces[3] - terraces[2]) * cliff +
    beside * (3 * wobble(x, -z, 0.022) + 1.2 * wobble(x, -z, 0.07)) -
    // Each terrace dips toward the river, so it can be seen on the way up.
    2.6 * (1 - beside)
  );
};
const land = mountains({
  seed: 'the falls',
  at: [0, -170],
  floor: valley,
  // Lower down the valley, and well back from the river.
  rise: (x, z) =>
    smooth(4, 120, bounds(x, z)) *
    smooth(8, 95, Math.min(farBank(x, z).edge, lake(x, z) + 8)) *
    mix(0.25, 1.1, smooth(120, -220, z)),
  peak: 290,
});

const greenLevel = lakeLevel + 2.6;
export default golfHole({
  name: 'The Falls',
  par: 5,
  seed: 'the falls',
  area: { left: -135, right: 215, far: -458, near: 124 },
  tees: [{ at: [100.8, 93.2], half: [4.5, 5.5], raise: 4.5, ease: 13 }],
  pin,
  routes: [{ name: 'Up the steps', via: [first, second] }],
  land,
  fairway,
  green,
  // Tilts toward the cliff, to hold a long iron.
  greenTop: (x, z) => greenLevel - 0.022 * (z + 382) + 0.8 * wobble(x, z, 0.09),
  greenEase: 7,
  bunkers: [
    {
      lobes: [
        { at: [-40.8, -79.2], size: [10, 5.6], turn: 0.4 },
        { at: [-52.8, -86.4], size: [7, 5.6], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    {
      lobes: [
        { at: [79.2, -240], size: [5.6, 10], turn: -0.2 },
        { at: [78, -254.4], size: [6.6, 6.6], turn: 0 },
      ],
      target: pin,
      depth: 0.9,
    },
    { lobes: [{ at: [-52.8, -365.6], size: [4.6, 3.7], turn: 0 }], target: pin, depth: 0.7 },
  ],
  bounds,
  trees: [
    [64.0, 126.0],
    [84.0, 116.0],
    [28.0, 111.0],
    [133.0, 110.0],
    [120.0, 109.0],
    [169.0, 107.0],
    [37.0, 104.0],
    [163.0, 94.0],
    [39.0, 92.0],
    [39.0, 82.0],
    [170.0, 81.0],
    [26.0, 79.0],
    [19.0, 75.0],
    [161.0, 71.0],
    [47.0, 46.0],
    [87.0, 43.0],
    [56.0, 38.0],
    [90.0, 36.0],
    [86.0, 21.0],
    [36.0, 19.0],
    [78.0, 18.0],
    [36.0, 9.0],
    [70.0, 4.0],
    [-6.0, 4.0],
    [2.0, 3.0],
    [85.0, 3.0],
    [-43.0, 1.0],
    [63.0, -8.0],
    [-41.0, -9.0],
    [81.0, -13.0],
    [-29.0, -14.0],
    [-9.0, -14.0],
    [73.0, -22.0],
    [-43.0, -24.0],
    [-1.0, -26.0],
    [98.0, -37.0],
    [80.0, -53.0],
    [-62.0, -94.0],
    [36.0, -111.0],
    [52.0, -118.0],
    [38.0, -129.0],
    [18.0, -136.0],
    [-65.0, -142.0],
    [-44.0, -144.0],
    [87.0, -154.0],
    [59.0, -162.0],
    [68.0, -179.0],
    [86.0, -182.0],
    [0.0, -187.0],
    [83.0, -190.0],
    [-4.0, -251.0],
    [-39.0, -253.0],
    [-31.0, -255.0],
    [-46.0, -260.0],
    [1.0, -261.0],
    [-12.0, -263.0],
    [-30.0, -271.0],
    [-16.0, -277.0],
    [-43.0, -279.0],
    [51.0, -297.0],
    [59.0, -300.0],
    [47.0, -319.0],
    [-48, -338],
    [50.0, -366.0],
    [29.0, -383.0],
    [43.0, -383.0],
    [32.0, -407.0],
    [23.0, -415.0],
    [18.0, -422.0],
    [-10.0, -444.0],
  ],
  habits: ['pine'],
  water: {
    level: lakeLevel,
    edge: lake,
    look: 'lake',
    beach: 0,
    bank: 9,
    slope: 0.32,
    basin: true,
  },
  streams,
  // Boulders stand along the river.
  rock: {
    scan: 'cliff',
    edge: (x, z) => Math.abs(bank(x, z).edge) + 0.6 - 6.5 * wobble(x, z, 0.14),
  },
  snow: 125,
  haze: 0.0005,
  time: 9 * 60,
  cloudBase: 115,
  landmark: { kind: 'lookout', at: [37, -426], yaw: -0.3 },
  // For the pool, the falls and the lake. A ball lost at the top crossed the edge at the cliff
  // face, where there is nowhere to play from but the foot of it.
  drop: { at: [26, -275], water: (_, z) => z + 283 },
  gallery: [
    // Right behind the green, around the far side of the lake, then beside the last fairway.
    {
      along: [
        [-58, -386],
        [-54, -391.5],
        [-44, -395.5],
        [-36, -397.5],
        [-27, -397],
        [-20.5, -391],
        [-19, -384],
      ],
      rows: 2,
    },
    {
      along: [
        [-76, -441],
        [-52, -442],
        [-22, -441],
        [0, -437],
      ],
      rows: 4,
    },
    {
      along: [
        [9, -412],
        [9, -398],
        [4, -384],
        [2, -368],
      ],
      rows: 3,
    },
    {
      along: [
        [14, -238],
        [13, -258],
      ],
      rows: 2,
    },
  ],
  views: [
    [[tee[0] + 0.5, 97], 2.1, first],
    [first, 1.8, second],
    [second, 1.8, pin],
    [[-6, -290], 1.8, [-44, -345]],
    [[-28, -392], 2, [60, -60]],
  ],
});
