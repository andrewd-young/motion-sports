import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { curve, ellipse, join, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 5 across a lagoon: three safe hops or two brave ones. Two big islands on the left
// are the way round, and too far out for the green to be reached from the first. One small
// island lies almost straight ahead, a full drive from the tee and a full wood from the
// green. Open sea lies all around.
const pin: Point = [36, -381.6],
  tee: Point = [0, 60],
  big: Point[] = [
    [-134, -116],
    [-105.6, -285.6],
  ],
  small: Point = [0, -178];
const lobes: Ellipse[] = [
  { at: [32, -381.6], size: [16, 13], turn: -0.3 },
  { at: [44, -387.6], size: [11, 11], turn: 0 },
];
const green: Shape = (x, z) => join(ellipse(x, z, lobes[0]), ellipse(x, z, lobes[1]), 8);

const mown: { patch: Ellipse; rough: number; scale: number; margin: number }[] = [
  {
    patch: { at: [-134, -120.8], size: [30, 41], turn: -0.35 },
    rough: 8.4,
    scale: 0.05,
    margin: 15.6,
  },
  {
    patch: { at: [-105.6, -288], size: [29, 39.6], turn: 0.4 },
    rough: 8.4,
    scale: 0.05,
    margin: 19.5,
  },
  { patch: { at: [10, -181], size: [34, 34], turn: 0 }, rough: 3.6, scale: 0.075, margin: 4.5 },
];
const fairways = mown.map(({ patch, rough, scale }): Shape => (x, z) => {
  // Far out to sea a rougher answer will do, and most of this hole is far out to sea.
  const away = Math.hypot(x - patch.at[0], z - patch.at[1]) - patch.size[1];
  return away > 90 ? away : ellipse(x, z, patch) + rough * wobble(x, -z, scale);
});
// A palm-covered hill stands behind the green.
const knoll: Shape = (x, z) => ellipse(x, z, { at: [67, -408], size: [44, 26], turn: -0.4 });
// Metres to the sea, negative on land.
const islands: Shape = (x, z) => {
  const apron = ellipse(x, z, { at: [9.8, -363.4], size: [17, 14], turn: 0 }),
    // Reaches toward the small island, for a ball that lies too badly there to go for the green.
    point = ellipse(x, z, { at: [-48, -250], size: [23, 19], turn: 0.3 });
  return (
    Math.min(
      join(join(green(x, z) - 13, knoll(x, z), 10), apron, 10),
      point,
      ...fairways.map((edge, i) => edge(x, z) - mown[i].margin),
      ellipse(x, z, { at: [0, 64], size: [25, 21], turn: 0 }),
    ) +
    8 * wobble(x, -z, 0.052)
  );
};
// Palm groves stand on that hill, and on the seaward side of the big islands. They are
// all behind or beside the lines of play.
const groves: Shape = (x, z) =>
  Math.max(
    Math.min(knoll(x, z) + 5, x + 110 + 0.34 * (z + 286) + 14 * wobble(x, z, 0.07)),
    5 - Math.min(green(x, z) - 5, ...fairways.map((edge) => edge(x, z))),
  );
const line = curve(
  [
    [0, 71],
    [-46, -130],
    [-22, -288],
    [26, -393.6],
  ],
  3,
);

export default golfHole({
  name: 'Stepping Stones',
  par: 5,
  seed: 'stepping stones',
  area: { left: -214, right: 146, far: -446, near: 106 },
  tees: [{ at: tee, half: [4.5, 5.5], raise: 1.6, ease: 9 }],
  pin,
  routes: [
    { name: 'Big islands', via: big },
    { name: 'Small island', via: [small] },
  ],
  land: (x, z) =>
    2.6 +
    1.6 * smooth(8, 24, -islands(x, z)) +
    2.4 * noise(x * 0.033 + 3, z * 0.033 + 6) +
    9 * smooth(6, -27, knoll(x, z)),
  fairway: (x, z) =>
    Math.min(
      ...fairways.map((edge) => edge(x, z)),
      path(x, z, [
        [13.9, -363.5],
        [26, -373.6],
      ]) -
        11 +
        3 * wobble(x, -z, 0.1),
    ),
  green,
  // Tilts toward the shots, which come in from the near side.
  greenTop: (x, z) => 4.4 - 0.02 * (z + 382) + 0.8 * wobble(x, z, 0.09),
  bunkers: [
    { lobes: [{ at: [12, -389.6], size: [5, 8], turn: -0.3 }], target: pin, depth: 0.7 },
    { lobes: [{ at: [44, -365.6], size: [8, 5], turn: -0.2 }], target: pin, depth: 0.7 },
    { lobes: [{ at: [-117.2, -142.4], size: [7.2, 6], turn: 0 }], target: big[1], depth: 0.8 },
  ],
  bounds: (x, z) =>
    path(x, z, line) -
    84 -
    90 * Math.sin(3.1 * smooth(-0.2, 1.2, (79 - z) / 473)) +
    17 * wobble(x, -z, 0.017),
  trees: [
    [-6, 75],
    [4, 75],
    [-117, -78],
    [-111, -85],
    [-162, -107],
    [-168, -112],
    [-97, -111],
    [-98, -122],
    [-117, -234],
    [-123, -239],
    [-111, -239],
    [-133, -251],
    [-76, -273],
    [-141, -273],
    [-74, -319],
    [-79, -327],
    [-113, -329],
    [-86, -332],
    [-100, -337],
    [51, -412],
    [72, -413],
    [64, -414],
    [91, -420],
    [69, -422],
  ],
  habits: ['palm'],
  woods: groves,
  spacing: 5,
  water: { level: 0, edge: (x, z) => -islands(x, z), look: 'sea', beach: 2, bank: 17 },
  // The sun has just come up over the islands ahead.
  time: 6 * 60 + 5,
  haze: 0.00055,
  clouds: 0.17,
  landmark: { kind: 'sailboat', at: [75, -119], yaw: 0.42 },
  views: [
    [[0, 64.6], 2.1, small],
    [big[0], 1.8, big[1]],
    [big[1], 1.8, pin],
    [small, 1.8, pin],
    [[-10, 60], 70, [0, -200]],
  ],
});
