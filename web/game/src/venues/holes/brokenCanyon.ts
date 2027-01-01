import { noise } from '../../graphics/random.ts';
import type { Stream } from '../../graphics/venue';
import { golfHole } from '../golfHole.ts';
import { chart, curve, ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Point, Shape } from '../shapes';

// A par 5 across mesa country. One canyon loops through the hole and is jumped twice. A
// second rings the green, which stands alone on a tower of rock.
const pin: Point = [105, -430],
  first: Point = [-65, -172.5],
  second: Point = [0, -322.5];

// Down the middle of the looping canyon, on past both sides of the hole.
const loop = curve([
  [-760, 30],
  [-520, -110],
  [-300, -60],
  [-137, -87],
  [12, -77],
  [105, -140],
  [78, -227],
  [-37, -247],
  [-150, -267],
  [-300, -335],
  [-540, -300],
  [-780, -420],
]);
const tower: Point = [106, -431],
  ring = 37;
// Where the water around the tower leaves it.
const outlet = curve([
  [143, -431],
  [186, -404],
  [400, -355],
  [620, -400],
  [820, -330],
]);
// Everything below asks for the canyon and the bounds again and again.
const known = { left: -480, right: 476, far: -860, near: 416 };
const middle = chart((x, z) => Math.min(path(x, z, loop), path(x, z, outlet) + 7.5), known, 4);
const canyon: Shape = (x, z) =>
  Math.min(middle(x, z) - 23.5, Math.abs(Math.hypot(x - tower[0], z - tower[1]) - ring) - 12.4) +
  10 * wobble(x, -z, 0.04);
// Buttresses and gullies along the walls, which the rim follows only a little.
const wall: Shape = (x, z) => {
  const d = canyon(x, z);
  return d + smooth(1, -5, d) * (6 * wobble(x, z, 0.11) + 2.4 * wobble(x, z, 0.29));
};
const depth = 36;
// Share of the drop at this many metres in from the rim: two cliffs, each above a slope of
// its own rubble.
const steps: Point[] = [
  [0.6, 0],
  [-0.4, 0.05],
  [-2.8, 0.42],
  [-6.2, 0.55],
  [-8.6, 0.87],
  [-15, 1],
];
function drop(d: number) {
  for (let i = 1; i < steps.length; i++) {
    const [from, a] = steps[i - 1],
      [to, b] = steps[i];
    if (d > to) return mix(a, b, Math.min(1, Math.max(0, (from - d) / (from - to))));
  }
  return 1;
}

const line = curve(
  [
    [-109, 70],
    [-57, -162],
    [2, -312],
    [105, -432],
  ],
  4,
);
const along = chart((x, z) => path(x, z, line), known, 4);
const bounds: Shape = (x, z) => along(x, z) - 72.5 + 20 * wobble(x, -z, 0.024);

// Mesas stand on the horizon, well clear of the hole.
function mesas(x: number, z: number, out: number) {
  const clear = smooth(130, 260, out);
  if (clear === 0) return 0;
  const shape = noise(x * 0.0052 + 11, z * 0.0052 + 4) + 0.16 * noise(x * 0.027, z * 0.027 + 8);
  return clear * (62 * smooth(0.6, 0.67, shape) + 48 * smooth(0.76, 0.81, shape));
}
// Both landing spots are on rises, for a view over the next jump.
const rise = (x: number, z: number, [atX, atZ]: Point, tall: number, wide: number) =>
  tall * Math.exp(-((x - atX) ** 2 + (z - atZ) ** 2) / wide ** 2);
const land: Shape = (x, z) => {
  const out = bounds(x, z);
  const meadow =
    44 +
    8 * noise(x * 0.0128 + 6, -z * 0.0128 + 12) +
    2 * noise(x * 0.0384 + 6, -z * 0.0384) +
    18 * smooth(0, 88, out) * noise(x * 0.016 + 3, -z * 0.016) +
    rise(x, z, first, 5, 42) +
    rise(x, z, second, 9, 48) +
    mesas(x, z, out);
  // The tower is as tall as the green, whatever the meadow around it does.
  const top = mix(49.6, meadow, smooth(ring - 5, ring + 5, Math.hypot(x - tower[0], z - tower[1])));
  const d = wall(x, z);
  return d > 0.6 ? top : mix(top, floor, drop(d));
};
const floor = 48 - depth;

const green: Shape = (x, z) =>
  join(
    ellipse(x, z, { at: [103, -428], size: [13, 12], turn: 0 }),
    ellipse(x, z, { at: [111, -435], size: [10, 9], turn: 0 }),
    6,
  );
const lanes = [
  curve(
    [
      [-87, -135],
      [-57, -177],
      [-5, -197],
    ],
    4,
  ),
  curve(
    [
      [-35, -300],
      [5, -327],
      [35, -360],
    ],
    4,
  ),
];
const mown = chart(
  (x, z) => Math.min(path(x, z, lanes[0]) - 22.5, path(x, z, lanes[1]) - 21),
  known,
  4,
);
const fairway: Shape = (x, z) => Math.max(mown(x, z) + 8 * wobble(x, -z, 0.04), 5 - canyon(x, z));

// Streams run a little below the canyon floor.
const course = (points: readonly Point[], from: number, to: number, width: number): Stream => ({
  course: points.map(([x, z], i) => [x, mix(from, to, i / (points.length - 1)), z, width]),
});
// The water parts at the back of the tower and meets again at the outlet.
const around = (side: number) =>
  Array.from({ length: 13 }, (_, i): Point => {
    const a = Math.PI * (1 - i / 12) * side;
    return [tower[0] + ring * Math.cos(a), tower[1] + ring * Math.sin(a)];
  });

export default golfHole({
  name: 'Broken Canyon',
  par: 5,
  seed: 'broken canyon',
  area: { left: -210, right: 210, far: -525, near: 120 },
  tees: [{ at: [-109, 61], half: [4, 5], raise: 7, ease: 16 }],
  pin,
  routes: [{ name: 'Jump, jump, land', via: [first, second] }],
  land,
  fairway,
  green,
  greenTop: (x, z) => 50 + 0.018 * (z + 430) + 0.8 * wobble(x, z, 0.09),
  greenEase: 8,
  bunkers: [
    {
      lobes: [
        { at: [-25, -160], size: [10, 6], turn: -0.4 },
        { at: [-12.5, -166], size: [7.5, 6], turn: 0 },
      ],
      target: second,
      depth: 1,
    },
    {
      lobes: [
        { at: [37.5, -327.5], size: [10, 6], turn: -1 },
        { at: [32.5, -340], size: [6, 7.5], turn: 0 },
      ],
      target: pin,
      depth: 1,
    },
    {
      lobes: [{ at: [-110, -182.5], size: [6, 11], turn: 0 }],
      target: second,
      depth: 0.9,
    },
  ],
  bounds,
  hazard: canyon,
  streams: [
    course(loop, floor + 1.2, floor + 0.2, 10),
    course([...around(1), ...outlet.slice(1)], floor + 0.8, floor - 0.6, 7.5),
    course(around(-1), floor + 0.8, floor + 0.5, 7.5),
  ],
  rock: { edge: wall, scan: 'sandstone' },
  trees: [
    [-65.0, 118.0],
    [-149.0, 116.0],
    [-57.0, 116.0],
    [-92.0, 114.0],
    [-131.0, 102.0],
    [-159.0, 99.0],
    [-170.0, 99.0],
    [-159.0, 87.0],
    [-177.0, 86.0],
    [-177.0, 75.0],
    [-33.0, 69.0],
    [-53.0, 67.0],
    [-78.0, 67.0],
    [-165.0, 63.0],
    [-88.0, 58.0],
    [-60.0, 58.0],
    [-48.0, 48.0],
    [-72.0, 33.0],
    [-147.0, 26.0],
    [-34.0, 23.0],
    [-130.0, 18.0],
    [-50.0, 17.0],
    [-35.0, 15.0],
    [-64.0, 6.0],
    [-75.0, 6.0],
    [-140.0, 5.0],
    [-53.0, -1.0],
    [-109.0, -1.0],
    [-127.0, -2.0],
    [-64.0, -4.0],
    [-137.0, -6.0],
    [-72.0, -6.0],
    [-72.0, -14.0],
    [-26.0, -15.0],
    [-77.0, -21.0],
    [-66.0, -29.0],
    [-45.0, -31.0],
    [-60.0, -52.0],
    [-2.0, -105.0],
    [-25.0, -109.0],
    [-8.0, -111.0],
    [-133.0, -118.0],
    [-12.0, -118.0],
    [-23.0, -121.0],
    [-38.0, -127.0],
    [-46.0, -129.0],
    [-135.0, -131.0],
    [-132.0, -145.0],
    [-123.0, -147.0],
    [-43.0, -152.0],
    [-115.0, -154.0],
    [-104.0, -163.0],
    [-91.0, -193.0],
    [-102.0, -206.0],
    [-91.0, -214.0],
    [-69.0, -215.0],
    [-106.0, -222.0],
    [-57.0, -274.0],
    [-85.0, -277.0],
    [-67.0, -279.0],
    [-88.0, -284.0],
    [-79.0, -285.0],
    [-64.0, -290.0],
    [68.0, -301.0],
    [55.0, -315.0],
    [-57.0, -315.0],
    [54.0, -328.0],
    [-33.0, -338.0],
    [61.0, -341.0],
    [86.0, -352.0],
    [121.0, -372.0],
    [140.0, -376.0],
    [158.0, -383.0],
    [140.0, -384.0],
    [55.0, -395.0],
    [41.0, -430.0],
    [12.0, -430.0],
    [37.0, -439.0],
    [45.0, -448.0],
    [88.0, -493.0],
  ],
  habits: ['round', 'vase'],
  time: 16 * 60,
  haze: 0.0008,
  clouds: 0.14,
  landmark: { kind: 'pergola', at: [-73, -242], yaw: 0.25 },
  views: [
    [[-109, 66], 2, first],
    [first, 1.7, second],
    [second, 1.7, pin],
    [[58, -392], 3, pin],
    [[20, -40], 40, [-60, -190]],
  ],
});
