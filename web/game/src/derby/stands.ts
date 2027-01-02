import type { Seat } from '../graphics/crowd.ts';
import type { hit } from './rules.ts';
import { step } from './rules.ts';

// The shape of the seating, for what is drawn and for what a ball meets.

// Radians either side of center field to the middle of each stand: one behind the wall, and one
// past the foul pole.
export const stands = [0.59, 0.86] as const;
const [inner, outer] = stands;
export const rows = Array.from({ length: 10 }, (_, row) => {
  // Metres from home plate to the middle of the row, and up to its bench.
  const distance = 102 + row * 0.94;
  return {
    distance,
    top: 0.83 + row * 0.52,
    // Half its length. Rows widen toward the back, to leave an even aisle where two stands meet
    // at an angle.
    half: (distance - 0.5) * Math.tan((outer - inner) / 2) - 0.85,
  };
});
// Steps up the aisles, two to a row.
export const aisle = { angle: (inner + outer) / 2, width: 1.7, tread: 0.47 } as const;
export const stairs = Array.from({ length: 21 }, (_, i) => ({
  distance: 102.2 + aisle.tread * i,
  top: 0.31 + 0.26 * i,
}));

// Where a point is from the middle of a stand: metres out from home plate, and along its rows.
// Both sides of the park are the same.
const out = (angle: number, x: number, z: number) =>
    Math.abs(x) * Math.sin(angle) - z * Math.cos(angle),
  along = (angle: number, x: number, z: number) =>
    Math.abs(Math.abs(x) * Math.cos(angle) + z * Math.sin(angle));

// Height of the bench or step here, or far down where there is none.
export function benchTop(x: number, z: number) {
  for (const angle of stands) {
    const from = out(angle, x, z) - rows[0].distance + 0.5;
    if (from < 0 || from > 9.46) continue;
    const row = rows[Math.min(9, Math.floor(from / 0.94))];
    if (along(angle, x, z) < row.half) return row.top;
  }
  const from = out(aisle.angle, x, z) - stairs[0].distance + aisle.tread / 2;
  if (from >= 0 && along(aisle.angle, x, z) < aisle.width / 2)
    return stairs[Math.floor(from / aisle.tread)]?.top ?? -Infinity;
  return -Infinity;
}

export function fillSeats(height: (x: number, z: number) => number, rand: () => number) {
  const seats: Seat[] = [];
  for (const side of [-1, 1])
    for (const angle of stands)
      for (const { distance, top, half } of rows)
        for (let offset = 0.6 - half; offset < half - 0.5; offset += 0.72) {
          if (rand() < 0.42) continue;
          const along = offset + 0.2 * (rand() - 0.5),
            x = side * distance * Math.sin(angle) + along * Math.cos(angle),
            z = -distance * Math.cos(angle) + along * side * Math.sin(angle);
          // The hill covers the ends of some of the back rows.
          if (height(x, z) < top) seats.push([x, top, z, -side * angle]);
        }
  return seats;
}

// How low and high above the bench a fan can catch a ball, how far to the side, and how low they
// let one drop that they could take overhead.
const low = 0.3,
  overhead = 1.4,
  high = 2.8,
  arm = 0.8;
type Flight = NonNullable<ReturnType<typeof hit>['flight']>;
export interface Catch {
  seat: number;
  at: readonly [x: number, y: number, z: number];
}

// Ends a flight in the hands of the first fan it comes to, if it comes to one.
export function caught(flight: Flight, seats: readonly Seat[]): Flight & { catch?: Catch } {
  const { path } = flight;
  const miss = (k: number, [x, y, z]: Seat) => {
    const above = path[k + 1] - y;
    return above < low || above > high ? Infinity : Math.hypot(path[k] - x, path[k + 2] - z);
  };
  for (let k = 3; k < path.length; k += 3) {
    const away = Math.hypot(path[k], path[k + 2]);
    if (away < 101 || away > 120 || path[k + 1] > 9 || path[k + 1] < rows[0].top + low) continue;
    let seat = -1,
      least = arm;
    for (let i = 0; i < seats.length; i++) {
      const gap = miss(k, seats[i]);
      if (gap < least) {
        least = gap;
        seat = i;
      }
    }
    if (seat < 0) continue;
    // Wait for it to come as near as it will.
    while (
      k + 3 < path.length &&
      path[k + 4] - seats[seat][1] > overhead &&
      miss(k + 3, seats[seat]) < least
    ) {
      k += 3;
      least = miss(k, seats[seat]);
    }
    const stopped = (k / 3) * step;
    return {
      ...flight,
      path: path.slice(0, k + 3),
      stopped,
      landed: Math.min(flight.landed, stopped),
      called: Math.min(flight.called, stopped),
      wet: false,
      catch: { seat, at: [path[k], path[k + 1], path[k + 2]] },
    };
  }
  return flight;
}
