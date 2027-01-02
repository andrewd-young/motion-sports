import { random } from '../graphics/random';
import type { Plant } from '../graphics/plants';
import type { Stream, Venue } from '../graphics/venue';
import { mountains } from '../venues/mountains';
import {
  chart,
  ellipse,
  join,
  mix,
  smooth,
  streamShape,
  wobble,
  type Shape,
} from '../venues/shapes';
import paint from './diamond.glsl?raw';
import { stands } from './stands';

// A diamond on a shelf of a limestone sea cliff, after the Calanques near Marseille and the
// headlands of Big Sur. Crags and woods stand around the foul lines, a river falls behind left
// field and again into the bay, and center field ends in air, with open sea beyond.
export const sea = -30;
export const light = [42, -186] as const;
// Where the floodlight towers stand: a pair behind the seats and a pair beside the foul lines.
export const towers = [
  [-56, -102],
  [56, -102],
  [-94, -42],
  [94, -42],
] as const;
const bed = sea - 9,
  // Metres from home plate to where the land is left wild.
  cleared = 104,
  cliffTop = 46;

const river: Stream = {
  course: [
    [-104, 50, -236, 8],
    [-88, 47.4, -198, 9],
    [-72, 46.6, -160, 9],
    [-63, 46, -134, 9],
    [-61.6, 45.2, -130, 9],
    [-60.6, 42.5, -127.8, 9],
    [-57.9, 2.2, -121.6, 11],
    [-56.8, 1.5, -119.4, 13],
    [-54.6, 1.42, -117, 15],
    [-51.4, 1.35, -115.2, 15],
    [-47.4, 1.3, -114.4, 14],
    [-43, 1.2, -114.6, 12],
    [-39, 1.05, -115.4, 11],
    [-35.5, 0.9, -116.4, 10],
    [-33, -0.4, -117, 10],
    [-31.4, -4, -117.4, 10],
    [-26.5, sea + 0.5, -119, 12],
    [-20, sea, -122, 20],
  ],
};
const bank = streamShape(river, 30);

const fromPlate = (x: number, z: number) => Math.sqrt(x * x + z * z);
// Metres outside the foul lines, negative between them.
const foul: Shape = (x, z) => (Math.abs(x) + z) * Math.SQRT1_2;
// Metres to where the mowing stops. The woods come closer in some places than others.
const mown: Shape = (x, z) =>
  Math.max(fromPlate(x, z) - 101.5, foul(x, z) - 21 - 9 * wobble(x, z, 0.045));

// Rocks that the sea has cut off from the shore, and the heights of their tops.
const stacks = [
  { at: [light[0], light[1]], size: [15, 12], turn: 0.4, top: 9 },
  { at: [-15, -178], size: [7, 9], turn: 0.5, top: 15 },
  { at: [2, -262], size: [12, 9], turn: 0.2, top: 31 },
  { at: [-34, -232], size: [6, 7], turn: 0, top: 20 },
] as const;

// Metres from the sea's edge, positive on land. The bay opens out beyond center field.
const shore: Shape = (x, z) => {
  const left = -33 - x - 0.55 * Math.max(0, -z - 134),
    right = x - 41 - 0.85 * Math.max(0, -z - 132);
  const sides = Math.max(left, right) + 9 * wobble(x, z, 0.05) + 5 * wobble(x, z, 0.3),
    shelf = cleared + 4 - fromPlate(x, z);
  return -join(-shelf, -sides, 5) + 3.5 * wobble(x, z, 0.17);
};

// Rock breaks along level beds, so a face climbs in steps: steep risers with ledges between.
// From 0 to 1, for a climb that is this far up.
function stepped(t: number, x: number, z: number, beds: number) {
  const level = t * beds + 0.9 * wobble(x, z, 0.045) + 0.35 * wobble(x, z, 0.21),
    bed = Math.floor(level),
    riser = smooth(0.28, 0.78, level - bed);
  // Nothing moves at the foot or the rim.
  const loose = smooth(0, 0.12, t) * smooth(1, 0.9, t);
  return mix(t, Math.min(1, Math.max(0, t + (riser - (level - bed)) / beds)), 0.9 * loose);
}

// The land before the mountains behind it have grown.
function floor(x: number, z: number) {
  const d = fromPlate(x, z),
    out = Math.max(d - cleared, foul(x, z) - 24),
    angle = (Math.atan2(x, -z) * 180) / Math.PI;
  let y = 0;
  if (out > 0) {
    const ragged = d + 15 * wobble(x, z, 0.05) + 8 * wobble(x, z, 0.13);
    // Broader and more broken than the smooth lip that the river falls over.
    const dry = smooth(5, 16, bank(x, z).edge),
      face = smooth(0, 1, (mix(d, ragged, dry) - 130) / mix(9, 12, dry));
    const crag =
      x < 0
        ? (cliffTop + 9 * wobble(x, z, 0.035) * dry) * mix(face, stepped(face, x, z, 4), dry)
        : 27 * stepped(smooth(122, 148, ragged), x, z, 3) + 9 * smooth(150, 185, ragged);
    // Banks for the stands, and a rise into the woods beside the foul lines.
    const bleachers = 5.6 * smooth(103, 114, d) * smooth(27, 32, Math.abs(angle));
    const woods = smooth(0, 34, foul(x, z) - 24) * (5 + 9 * wobble(x, z, 0.04));
    y = Math.max(0, bleachers, woods) + crag + 1.3 * smooth(0, 9, out);
    y += 2.4 * smooth(4, 20, out) * wobble(x, z, 0.09);
  }
  y = mix(bed, y, stepped(smooth(-13, 1.5, shore(x, z)), x, z, 5));
  for (const stack of stacks) {
    const edge = ellipse(x, z, stack) + 5 * wobble(x, z, 0.13) + 3 * wobble(x, z, 0.35);
    if (edge < 9)
      y = Math.max(
        y,
        mix(bed, stack.top + 3 * wobble(x, z, 0.1), stepped(smooth(9, 0, edge), x, z, 5)),
      );
  }
  return y;
}
const land = mountains({
  seed: 'breakwater',
  at: [0, -120],
  floor,
  // Behind the crags, then headlands that step down to open sea beyond center field.
  rise: (x, z) => {
    const d = fromPlate(x, z),
      aside = Math.abs((Math.atan2(x, -z) * 180) / Math.PI - 5);
    return Math.max(
      smooth(158, 300, d) * smooth(6, 80, shore(x, z)) * smooth(6, 60, bank(x, z).edge),
      0.75 * smooth(360, 560, d) * smooth(13, 38, aside),
    );
  },
  peak: 250,
});

function height(x: number, z: number) {
  const d = fromPlate(x, z);
  if (d < 100 && foul(x, z) < 20) return 0.18 * (1 - smooth(0.7, 2.7, Math.hypot(x, z + 18.8)));
  const y = land(x, z),
    { edge, surface } = bank(x, z);
  if (edge > 7 || surface < sea + 3) return y;
  return mix(surface + Math.max(-1.2, 0.4 * edge), y, smooth(0.5, 7, edge));
}

export function coast(): Venue {
  const area = { left: -156, right: 156, near: 48, far: -240 };
  const steepness: Shape = (x, z) => {
    const y = height(x, z);
    return Math.hypot(height(x + 0.6, z) - y, height(x, z + 0.6) - y) / 0.6;
  };
  const rock: Shape = (x, z) =>
    Math.max(
      Math.min(
        4 * (1.3 - steepness(x, z)),
        // Boulders along the river.
        Math.abs(bank(x, z).edge) + 0.4 - 6 * wobble(x, z, 0.14),
      ),
      2.5 - mown(x, z),
    );
  // Asked for over and over, but slow to work out.
  const bare = chart(rock, area, 1);
  const wild: Shape = (x, z) => Math.min(mown(x, z), bare(x, z), bank(x, z).edge);

  const venue: Venue = {
    area,
    height,
    paint,
    dirt: true,
    surfaces: (x, z) => {
      const { edge, slope } = bank(x, z);
      // A waterfall runs over bare rock.
      return [mown(x, z), slope > 0.6 ? Math.max(edge, 0.5) : edge, edge, 100];
    },
    grass: (x, z, cropped) => (cropped || height(x, z) < sea + 2 ? 0 : smooth(0.4, 3, wild(x, z))),
    trees: [],
    plants: [],
    streams: [river],
    waterline: (x, z) => {
      const { edge, surface } = bank(x, z);
      return Math.max(sea, edge < 1 ? surface : -Infinity);
    },
    water: {
      level: sea,
      look: 'sea',
      // The bay, and the headlands and rocks out beyond it.
      shores: { left: -200, right: 360, near: -100, far: -600 },
    },
    rock: {
      edge: rock,
      scan: 'limestone',
      outside: (x, z) => mown(x, z) - 3,
      // Clear of the falls and the field.
      juts: (x, z) =>
        5.5 *
        smooth(1, 7, bank(x, z).edge) *
        smooth(4, 12, mown(x, z)) *
        // Nobody sees the far sides of the woods.
        smooth(60, 20, z) *
        smooth(150, 130, Math.abs(x)),
    },
    treeLine: (x, z) => shore(x, z) > 20 && height(x, z) > 16 && bank(x, z).edge > 4,
  };

  const rand = random('breakwater woods');
  const clear = (x: number, z: number) => {
    const d = fromPlate(x, z),
      angle = (Math.atan2(x, -z) * 180) / Math.PI;
    // Leave the falls, the stands and the view from above home plate open.
    return (
      (angle > -31 && angle < -12 && d < 133) ||
      (Math.abs(angle) > 24 && Math.abs(angle) < 44 && d < 114) ||
      // Where balls to right field come down.
      (angle > 14 && angle < 36 && d < 131) ||
      Math.hypot(x, z - 14) < 31 ||
      // Nor anything in front of the lighthouse.
      (Math.hypot(x - light[0], z - light[1]) < 24 && z > light[1] - 5)
    );
  };
  for (let i = 0; i < 9000 && venue.trees.length < 620; i++) {
    const x = area.left + rand() * (area.right - area.left),
      z = area.far + rand() * (area.near - area.far);
    const y = height(x, z);
    if (y < 1 || clear(x, z) || mown(x, z) < 4 || bank(x, z).edge < 4) continue;
    // Small ones cling to ledges in the rock.
    const ledge = bare(x, z) < 1.2;
    if (ledge && (steepness(x, z) > 1.1 || rand() < 0.5)) continue;
    const apart = ledge ? 3.2 : 4.6;
    if (venue.trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < apart)) continue;
    // Dark, round-headed coast pines on the high ground, a few tall ones among them, and
    // palms down by the field.
    const high = ledge || y > 20 + 8 * rand(),
      kind = rand(),
      dry = rand();
    venue.trees.push({
      habit: high ? (kind < 0.16 && !ledge ? 'pine' : 'round') : kind < 0.14 ? 'palm' : 'round',
      radius: ledge ? 1 + 0.9 * rand() : 2.1 + 2.1 * rand(),
      x,
      z,
      tone: high
        ? [0.52 + 0.16 * dry, 0.56 + 0.08 * dry, 0.58]
        : [0.8 + 0.2 * dry, 0.78 + 0.06 * dry, 0.7],
    });
  }
  const kinds: Plant['kind'][] = ['fern', 'fern', 'sedge', 'bent'];
  for (let i = 0; i < 26_000 && venue.plants.length < 2600; i++) {
    const x = area.left + rand() * (area.right - area.left),
      z = area.far + rand() * (area.near - area.far);
    const edge = mown(x, z);
    // Thickest along the edge of the mowing and beside the river.
    if (Math.min(edge, bank(x, z).edge) > 3 + 22 * rand() ** 2) continue;
    if (wild(x, z) < 1 || height(x, z) < 0) continue;
    const size = 0.8 + 0.9 * rand();
    venue.plants.push({
      kind: kinds[Math.floor(rand() * kinds.length)],
      x,
      z,
      yaw: 2 * Math.PI * rand(),
      scale: [size, size * (0.8 + 0.5 * rand()), size],
    });
  }
  // Cut down what the floodlights, the outer stands and the aisles need gone afterward, so the
  // rest of the woods stay put.
  const from = ({ x, z }: { x: number; z: number }) =>
    Math.min(...towers.map(([a, b]) => Math.hypot(x - a, z - b)));
  const seated = ({ x, z }: { x: number; z: number }, room: number) =>
    fromPlate(x, z) < 112 + room &&
    Math.abs(Math.abs(Math.atan2(x, -z)) - stands[1]) * 102 < 13 + room;
  venue.trees = venue.trees.filter((tree) => from(tree) > 8 && !seated(tree, 3));
  venue.plants = venue.plants.filter((plant) => from(plant) > 2.4 && !seated(plant, 2));
  return venue;
}
