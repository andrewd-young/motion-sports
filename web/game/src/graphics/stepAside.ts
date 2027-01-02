// Where people standing about go to let something past.

export type Spot = readonly [x: number, z: number];
// A circle to be clear of by a time, in seconds from now.
export interface Danger {
  x: number;
  z: number;
  radius: number;
  time: number;
}
export interface Move {
  to: Spot;
  // When the first danger reaches where they are or were to be, or infinity if none does.
  by: number;
}

// Metres between two people, and the furthest anyone goes to find room.
const apart = 0.75,
  furthest = 14;
const ring = 0.5,
  // Turns by this much never line up, so a ring of places to try has no gaps in common.
  golden = 2.4;

const within = (metres: number, [x, z]: Spot, [a, b]: Spot) =>
  (x - a) ** 2 + (z - b) ** 2 < metres ** 2;

// Everyone stays put, or goes home if given homes, unless that is in danger. Then they take the
// nearest free place. It is all decided at once, before anyone sets off. Spots are where people
// are, or are on their way to from `now`.
export function stepAside(
  spots: readonly Spot[],
  dangers: readonly Danger[],
  standable: (x: number, z: number) => boolean,
  homes = spots,
  now = spots,
): Move[] {
  const clear = (spot: Spot) =>
    !dangers.some((danger) => within(danger.radius, spot, [danger.x, danger.z]));
  const taken: Spot[] = [],
    moves: Move[] = [];
  const free = (spot: Spot) => !taken.some((other) => within(apart, spot, other));
  const settle = (i: number, to: Spot) => {
    let by = Infinity;
    for (const { x, z, radius, time } of dangers)
      if (time < by && (within(radius, now[i], [x, z]) || within(radius, spots[i], [x, z])))
        by = time;
    taken.push(to);
    moves[i] = { to, by };
  };
  const unsettled = spots.flatMap((_, i) => {
    if (!clear(homes[i])) return [i];
    settle(i, homes[i]);
    return [];
  });
  for (const i of unsettled) settle(i, nearest(spots[i]) ?? spots[i]);
  return moves;

  function nearest(from: Spot): Spot | undefined {
    if (clear(from) && free(from)) return from;
    for (let away = ring, turn = 0; away < furthest; away += ring) {
      const tries = Math.ceil((2 * Math.PI * away) / ring);
      turn += golden;
      for (let i = 0; i < tries; i++) {
        const angle = turn + (2 * Math.PI * i) / tries,
          spot: Spot = [from[0] + away * Math.cos(angle), from[1] + away * Math.sin(angle)];
        // The ground takes longest to measure, so ask about it last.
        if (clear(spot) && free(spot) && standable(...spot)) return spot;
      }
    }
  }
}
