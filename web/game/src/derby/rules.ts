// All batters see the same pitches in the same order. Negative angles go left.
export const pitches = [
  { duration: 1.25, target: 0 },
  { duration: 1.1, target: -1 },
  { duration: 1.38, target: 1 },
  { duration: 0.92, target: 0 },
  { duration: 1.28, target: -1 },
  { duration: 1, target: 1 },
] as const;
export const fence = 100,
  wallHeight = 3,
  step = 1 / 120;
export function sector(degrees: number) {
  return degrees < -15 ? -1 : degrees > 15 ? 1 : 0;
}

export interface Result {
  call: 'Home run' | 'Off the wall' | 'Bounced over' | 'Short' | 'Foul' | 'Miss';
  distance: number;
  points: number;
  bonus: boolean;
  timing: string;
}
export function miss(timing: string): Result {
  return { call: 'Miss', distance: 0, points: 0, bonus: false, timing };
}

export function score(results: readonly Result[]) {
  let points = 0,
    longest = 0,
    homers = 0;
  for (const r of results) {
    points += r.points;
    if (r.call === 'Home run') {
      longest = Math.max(longest, r.distance);
      homers++;
    }
  }
  return { points, longest, homers };
}

// The side of the field a fair ball went to, since a good pitch to pull is not "early".
const fields = ['Left field', 'Center field', 'Right field'] as const;
const gravity = 8.5,
  // Seconds a ball may bounce and roll after it lands.
  rolling = 1.8;

// Error in seconds from the plate. The barrel pulls early contact to left field. Under
// runs from -1, where the barrel topped the ball, to 1, where it cut beneath it.
// Integrate quadratic drag with a little lift from backspin.
export function hit(
  index: number,
  error: number,
  speed: number,
  ground: (x: number, z: number) => number = () => 0,
  water: (x: number, z: number) => number = () => -Infinity,
  contact = { y: 1, z: 0, under: 0 },
) {
  const degrees = error * 265,
    angle = (degrees * Math.PI) / 180;
  if (Math.abs(error) > 0.22) return { result: miss(error < 0 ? 'Early' : 'Late') };
  // A lazy swing drops in the outfield. Only a full one clears the wall with room to spare.
  const power = Math.min(1, Math.max(0, (speed - 120) / 480));
  const exit = (24 + 27 * power) * (1 - 6 * error * error);
  const loft =
    ((31 - 200 * error * error + (contact.under > 0 ? 34 : 20) * contact.under) * Math.PI) / 180;
  let across = exit * Math.cos(loft),
    up = exit * Math.sin(loft),
    distance = 0,
    y = contact.y,
    cleared = false,
    wall = false,
    hopped = false,
    wet = false,
    carry = 0,
    // Metres above the wall as the ball got there, for a fair ball that did.
    margin: number | undefined,
    landed = Infinity,
    // When everyone can see what it was.
    called = Infinity;
  const path = [0, y, contact.z];
  const foul = Math.abs(degrees) > 45;
  for (let frame = 1; frame < 12 / step; frame++) {
    const drag = 0.0043 * Math.hypot(across, up);
    across -= drag * across * step;
    up -= (gravity + drag * up) * step;
    const last = distance;
    distance += step * across;
    y += step * up;
    if (!foul && last < fence && distance >= fence) {
      const flying = landed === Infinity;
      if (flying) margin = y - wallHeight;
      if (y > wallHeight) {
        // Only a ball that has not touched the field counts.
        if (flying) {
          cleared = true;
          called = (frame + 8) * step;
        } else hopped = true;
      } else {
        // Drop back onto the warning track.
        if (flying) {
          wall = true;
          landed = frame * step;
          carry = fence;
        }
        distance = fence - 0.3;
        across *= -0.25;
      }
    }
    const x = distance * Math.sin(angle),
      z = contact.z - distance * Math.cos(angle);
    const land = distance > fence ? ground(x, z) : 0,
      level = distance > fence ? water(x, z) : -Infinity,
      floor = Math.max(land, level);
    const down = y <= floor;
    // Measured where it comes back to the height of the field, not in the sea below.
    if (y <= 0) carry ||= distance;
    if (down) {
      // Against a cliff it stays where it hit.
      if (floor - y < 1) y = floor;
      if (landed === Infinity) {
        landed = frame * step;
        carry ||= distance;
      }
      up = up < -1.5 ? -0.4 * up : 0;
      across *= up ? 0.62 : 0.985;
    }
    path.push(x, y, z);
    if (down && distance > fence) {
      wet = level > land;
      break;
    }
    // One that hopped the wall still has to come down.
    if (!hopped && frame * step > landed + rolling) break;
  }
  const bonus = cleared && sector(degrees) === pitches[index].target;
  const points = cleared ? (bonus ? 2 : 1) * (index === pitches.length - 1 ? 2 : 1) : 0;
  const result: Result = {
    call: foul
      ? 'Foul'
      : wall
        ? 'Off the wall'
        : cleared
          ? 'Home run'
          : hopped
            ? 'Bounced over'
            : 'Short',
    distance: Math.round(carry),
    points,
    bonus,
    timing: foul ? (error < 0 ? 'Early' : 'Late') : fields[sector(degrees) + 1],
  };
  const stopped = (path.length / 3 - 1) * step;
  return {
    result,
    flight: {
      path: new Float32Array(path),
      stopped,
      landed,
      called: Math.min(called, landed),
      wet,
      margin,
    },
  };
}
