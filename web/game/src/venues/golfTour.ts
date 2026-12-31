import { circle, drift, fly, type Take } from '../graphics/flyover.ts';
import type { GolfHole } from './golfHole';

// Metres up for a view from where a player stands, whose own eye height shows mostly turf.
const lowest = 4;

// The camera moves that show off a hole, worked out from what every hole has: up to the
// green the way it is played, around the pin, then past each of its views.
export function golfTour({
  venue,
  tee,
  pin,
  routes,
  views,
}: Pick<GolfHole, 'venue' | 'tee' | 'pin' | 'routes' | 'views'>): Take[] {
  return [
    fly(venue, [tee, ...(routes?.[0].via ?? []), pin]),
    circle(venue, pin, 24, 7),
    // The last view takes in the whole hole. The first is from the tee, where the flight began.
    ...[views.at(-1)!, ...views.slice(1, -1)].map(([from, eye, to]) =>
      drift(venue, from, Math.max(eye, lowest), to),
    ),
  ];
}
