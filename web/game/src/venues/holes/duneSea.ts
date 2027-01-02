import { noise } from '../../graphics/random.ts';
import { golfHole } from '../golfHole.ts';
import { box, ellipse, join, mix, path, smooth, wobble } from '../shapes.ts';
import type { Ellipse, Point, Shape } from '../shapes';

// A par 4 through a desert. Everything is sand but the tee, two patches of fairway and an
// oasis, where the green lies beside a pond.
const tee: Point = [-85, 67.5],
  pin: Point = [-32, -248];
const green: Shape = (x, z) =>
  join(
    ellipse(x, z, { at: [-34, -246], size: [14, 12], turn: -0.2 }),
    ellipse(x, z, { at: [-24, -254], size: [11, 9], turn: 0 }),
    7,
  );
const pond: Shape = (x, z) =>
  join(
    ellipse(x, z, { at: [-66.8, -239.9], size: [12.4, 15.6], turn: -0.17 }),
    ellipse(x, z, { at: [-59.5, -253.8], size: [9.7, 9.7], turn: 0 }),
    6,
  ) +
  3 * wobble(x, -z, 0.09);
const big: Ellipse = { at: [50.6, -128.8], size: [19.5, 31], turn: 0.45 },
  small: Ellipse = { at: [-57.8, -129.5], size: [16.5, 18.5], turn: 0 };
const approach: Point[] = [
  [-28, -223],
  [-29.5, -233],
];
const fairway: Shape = (x, z) =>
  Math.min(
    ellipse(x, z, big) + 6.9 * wobble(x, -z, 0.061),
    ellipse(x, z, small) + 5.7 * wobble(x, -z, 0.07),
    path(x, z, approach) - 10.5 + 3 * wobble(x, -z, 0.1),
  );
// The palms furthest from the pond, which the grass reaches a little past.
const palms: Point[] = [
  [-62, -211],
  [-82, -223],
  [-87, -237],
  [-86, -248],
];
// Metres to the edge of the grass.
const grassy: Shape = (x, z) =>
  Math.min(
    fairway(x, z) - 6.9,
    join(green(x, z), pond(x, z), 10) - 10,
    path(x, z, palms) - 5.5,
    box(x, z, tee, [4.5, 5.5]) - 6.5,
  ) +
  5.5 * wobble(x, -z, 0.078);
const bounds: Shape = (x, z) =>
  Math.min(
    ellipse(x, z, { at: [0, -128.8], size: [106, 115], turn: 0 }),
    path(x, z, [
      [-85, 73.6],
      [-53, -46],
    ]) - 41.4,
    ellipse(x, z, { at: [-41, -244], size: [64, 47], turn: 0 }),
  ) +
  18.4 * wobble(x, -z, 0.026);

// A dune climbs gently on the side the wind comes from. Past its crest sand slides down
// at the steepest angle it can hold, so the crest is sharp wherever the two sides meet.
const repose = 0.62;
function dunes(x: number, z: number, apart: number, tall: number, bend: number, seed: number) {
  // Counts dunes along the wind. Bends in it make the crests wander.
  const count = (x: number, z: number) =>
    (0.57 * x - 0.82 * z) / apart +
    bend * noise((x / apart) * 0.62 + seed, (z / apart) * 0.62 + 6) +
    0.16 * noise((x / apart) * 2.1, (z / apart) * 2.1 + seed);
  const n = count(x, z),
    along = n - Math.floor(n),
    reach = apart / 50;
  const across = (count(x + reach, z) - n) / reach,
    down = (count(x, z + reach) - n) / reach;
  // Metres to the foot of the slip face.
  const foot = (1 - along) / Math.max(0.35 / apart, Math.sqrt(across * across + down * down));
  const height = tall * (0.55 + 0.75 * noise((x / apart) * 0.8 + seed, (z / apart) * 0.8));
  // Rounded over the width of a grid cell, or the crest would show it.
  return join(height * smooth(-0.12, 1.05, along) - 0.03 * height, repose * foot, 0.012 * apart);
}
const land: Shape = (x, z) => {
  const open = smooth(0, 17, grassy(x, z)),
    out = bounds(x, z);
  let y = 3 + 2.4 * noise(x * 0.026 + 1, -z * 0.026 + 2);
  if (open === 0) return y;
  // Bigger ones close in around the hole, and long ridges make the horizon.
  const far = smooth(60, 300, out);
  if (far < 1)
    y +=
      open *
      (1 - far) *
      (dunes(x, z, 58, mix(11, 21, smooth(-12, 50, out)), 2.1, 3) +
        dunes(x, z, 17, 1.5, 1.6, 9) * smooth(0, 0.4, noise(x * 0.021, z * 0.021 + 5) - 0.3));
  if (far > 0) y += far * (6 + dunes(x, z, 230, 62, 1.5, 5));
  return y;
};

export default golfHole({
  name: 'Dune Sea',
  par: 4,
  seed: 'dune sea',
  area: { left: -150, right: 144, far: -306, near: 105 },
  tees: [{ at: tee, half: [4, 5], raise: 7.5, ease: 14 }],
  pin,
  routes: [
    { name: 'Via the big patch', via: [[50.6, -126.5]] },
    { name: 'Via the small patch', via: [[-57.5, -128.8]] },
  ],
  land,
  fairway,
  green,
  greenTop: (x, z) => 5 - 0.02 * (z + 248) + 0.7 * wobble(x, z, 0.09),
  greenEase: 12,
  bunkers: [],
  sand: (x, z) => -grassy(x, z),
  bounds,
  // Nothing grows out in the dunes.
  woods: () => 1,
  water: { level: 2.2, edge: pond, look: 'lake', beach: 0, bank: 7, slope: 0.3, basin: true },
  trees: [
    [-63.0, -212.0],
    [-69.0, -217.0],
    [-59.0, -220.0],
    [-81.0, -224.0],
    [-51.0, -229.0],
    [-87.0, -237.0],
    [-85.0, -247.0],
    [-78.0, -260.0],
    [-69.0, -265.0],
    [-52.0, -268.0],
    [-60.0, -270.0],
  ],
  habits: ['palm'],
  // Low enough for the dunes to shade each other.
  time: 18 * 60 + 30,
  clouds: 0.09,
  landmark: { kind: 'pergola', at: [-84, -293], yaw: 0.22 },
  views: [
    [tee, 6.5, [50.6, -126.5], 7],
    [[50.6, -126.5], 1.7, pin],
    [[-57.5, -128.8], 1.7, pin],
    [[-26, -218], 2.2, pin],
    [[-60, 20], 45, [0, -150]],
  ],
});
