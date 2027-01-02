import type { Danger, Spot } from '../graphics/stepAside.ts';
import type { Seat } from '../graphics/crowd.ts';
import type { Venue } from '../graphics/venue.ts';
import { step, type Shot } from './golfFlight.ts';
import type { GolfHole } from './golfHole.ts';
import type { Point } from './shapes.ts';

// People stand along a line of points, this many rows deep away from the pin.
export interface Gallery {
  along: readonly Point[];
  rows: number;
}
type Land = Omit<Venue, 'paint'>;

const spacing = 0.95;
// A ball higher than this over the ground passes overhead.
const head = 2.8;
// Metres to keep from a ball going by, and from where it stops, so it can be played.
const passing = 1.6,
  resting = 5;
// How long the player takes to walk up, which is how long the crowd has to let them in.
const arriving = 1.6;
// Nobody goes further than this to make way, so a ball further away can be ignored.
const nearby = 17;

// Whether someone can stand here: dry, not too steep, and off the green, the sand and the rocks.
export const standing = (venue: Land) => (x: number, z: number) => {
  const [, green, sand] = venue.surfaces(x, z);
  if (green < 1.5 || sand < 0.5 || (venue.rock && venue.rock.edge(x, z) < 0.3)) return false;
  if (venue.trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 1.3)) return false;
  const y = venue.height(x, z);
  if (y < (venue.waterline?.(x, z) ?? -Infinity) + 0.2) return false;
  return Math.hypot(venue.height(x + 0.5, z) - y, venue.height(x, z + 0.5) - y) < 0.4;
};

export function seats(hole: Omit<GolfHole, 'venue'> & { venue: Land }, rand: () => number) {
  const { gallery = [], venue, pin } = hole,
    stand = standing(venue),
    result: Seat[] = [];
  for (const { along, rows } of gallery)
    for (let i = 1; i < along.length; i++) {
      const [x0, z0] = along[i - 1],
        [x1, z1] = along[i],
        length = Math.hypot(x1 - x0, z1 - z0),
        across: Point = [(z1 - z0) / length, (x0 - x1) / length];
      // Further rows are on the side away from the pin.
      const side = across[0] * (pin[0] - x0) + across[1] * (pin[1] - z0) > 0 ? -1 : 1;
      for (let row = 0; row < rows; row++)
        for (let d = 0.5 * spacing * (row % 2); d < length; d += spacing) {
          const gap = rand() < 0.14 + 0.12 * row,
            t = (d + 0.5 * (rand() - 0.5)) / length,
            // Loose, not in ranks.
            out = side * (row * spacing + 1.1 * (rand() - 0.5) + 0.7 * Math.sin(d * 0.45));
          const x = x0 + t * (x1 - x0) + out * across[0],
            z = z0 + t * (z1 - z0) + out * across[1];
          if (gap || venue.surfaces(x, z)[0] < 1.5 || !stand(x, z)) continue;
          // Where two lines meet, nobody stands on anyone.
          if (result.some(([a, , b]) => Math.hypot(a - x, b - z) < 0.75)) continue;
          result.push([x, venue.height(x, z), z, Math.atan2(pin[0] - x, pin[1] - z)]);
        }
    }
  return result;
}

// Room around a ball to swing at it, and to see ahead, and off the others' balls.
export function room(x: number, z: number, heading: number, others: readonly Point[] = []) {
  const result: Danger[] = [{ x, z, radius: resting, time: arriving }];
  for (const [x, z] of others) result.push({ x, z, radius: passing, time: arriving });
  for (let ahead = -8; ahead < 40; ahead += 2)
    result.push({
      x: x + ahead * Math.sin(heading),
      z: z - ahead * Math.cos(heading),
      radius: 2.5 + 0.06 * Math.max(0, ahead),
      time: arriving,
    });
  return result;
}

// Everywhere near these people that a shot passes at head height or lower, then where it stops
// and where the camera comes to watch it.
export function dangers(
  { path, stopped }: Shot,
  [cameraX, cameraZ]: Point,
  spots: readonly Spot[],
  height: Venue['height'],
) {
  const near = (x: number, z: number) => spots.some(([a, b]) => Math.hypot(a - x, b - z) < nearby);
  const result: Danger[] = [];
  let lastX = Infinity,
    lastZ = Infinity;
  for (let i = 0; i < path.length; i += 6) {
    const x = path[i],
      z = path[i + 2];
    if (Math.hypot(x - lastX, z - lastZ) < 0.6) continue;
    lastX = x;
    lastZ = z;
    if (near(x, z) && path[i + 1] - height(x, z) < head)
      result.push({ x, z, radius: passing, time: (i / 3) * step });
  }
  const [x, , z] = path.subarray(-3);
  if (!near(x, z)) return result;
  result.push({ x, z, radius: resting, time: stopped });
  // The camera comes in from behind where it stops.
  const away = Math.hypot(cameraX - x, cameraZ - z) || 1;
  for (let d = 0; d < away + 8; d += 2)
    result.push({
      x: x + (d / away) * (cameraX - x),
      z: z + (d / away) * (cameraZ - z),
      radius: 3,
      time: stopped,
    });
  return result;
}
