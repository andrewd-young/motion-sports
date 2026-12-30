import type { Venue } from '../graphics/venue';
import type { Strike } from './golfSwing';

// How a golf ball leaves the club, flies, bounces and rolls. No rendering, and
// nothing random: the same strike on the same ground always gives the same shot.

export const radius = 0.0214;
const degrees = Math.PI / 180;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface Launch {
  // Metres per second off the club.
  speed: number;
  // Radians above level.
  loft: number;
  // How far the backspin leans over, in radians. Positive bends right.
  tilt: number;
}

// Every number that turns a swing into a shot. Tuned on one player's swings, so
// expect to change them: full swings turn 590-830°/s from 210-280° back, half
// swings 440-630°/s from 110-150°, and putts 130-380°/s from 35-90°.
export function launch({ backswing, speed, curve }: Strike): Launch {
  // Length of backswing sets most of the distance, because full and half swings
  // can be equally fast. The cube root keeps a rushed swing from flying the green.
  const size = Math.min(1, backswing / 200) ** 0.7;
  const pace = Math.cbrt(Math.min(speed, 900) / 700);
  // Strokes shorter than 100° stay on the ground, and past 110° they are swings.
  const swung = smooth(100, 110, backswing);
  return {
    speed: mix(0.015 * speed, 47.5 * size * pace, swung),
    loft: 19 * swung * degrees,
    // The curve is capped at 30, which bends a full shot about 15 m.
    tilt: 0.7 * curve * degrees,
  };
}

interface Surface {
  // Share of a normal turf bounce, and of the forward speed kept in a hard one.
  bounce: number;
  keep: number;
  // Slowing while rolling, in m/s².
  drag: number;
}
const green: Surface = { bounce: 1, keep: 0.55, drag: 0.6 },
  fairway: Surface = { bounce: 1, keep: 0.5, drag: 1.2 },
  rough: Surface = { bounce: 0.6, keep: 0.35, drag: 3.5 },
  sand: Surface = { bounce: 0.1, keep: 0.1, drag: 12 };

export type Ground = Pick<Venue, 'height' | 'surfaces'>;

// Edges match the paint in golf.glsl, where a collar of fairway rings the green.
function surfaceAt(ground: Ground, x: number, z: number) {
  const [mown, putting, bunker] = ground.surfaces(x, z);
  if (bunker < 0) return sand;
  if (putting < 0) return green;
  return Math.min(mown, putting - 1.2) < 0 ? fairway : rough;
}

export const step = 1 / 120;
// Give up on a ball that never settles.
const longest = 60 / step,
  gravity = 9.81,
  // Air resistance and backspin lift per metre, for a golf ball at sea level.
  airDrag = 0.0048,
  airLift = 0.0036;

export interface Shot {
  // Centre of the ball as x, y, z at every step, from the club to rest.
  path: Float32Array;
  // Seconds until it first touches the ground, and until it stops.
  landed: number;
  stopped: number;
}

// Work out a whole shot at once, toward -z. Playing it back afterward gives the
// same result at any frame rate, and the camera knows where the ball will land.
export function fly(
  ground: Ground,
  from: readonly [x: number, y: number, z: number],
  { speed, loft, tilt }: Launch,
): Shot {
  let [x, y, z] = from;
  let vx = 0,
    vy = speed * Math.sin(loft),
    vz = -speed * Math.cos(loft);
  // A putt rolls from the start. Dropping off the peg would take half its speed.
  let landed = 0,
    rolling = loft === 0;
  if (rolling) y = ground.height(x, z) + radius;
  const path = [x, y, z];

  for (let i = 1; i <= longest; i++) {
    if (!rolling) {
      const v = Math.hypot(vx, vy, vz),
        level = Math.hypot(vx, vz) || 1;
      // Lift acts square to the flight: up, leaning to the side with the spin.
      const up = airLift * v * v * Math.cos(tilt),
        side = airLift * v * v * Math.sin(tilt);
      const rise = vy / (v || 1);
      const ax = -airDrag * v * vx - (up * rise * vx) / level - (side * vz) / level,
        ay = -airDrag * v * vy + (up * level) / (v || 1) - gravity,
        az = -airDrag * v * vz - (up * rise * vz) / level + (side * vx) / level;
      vx += ax * step;
      vy += ay * step;
      vz += az * step;
      x += vx * step;
      y += vy * step;
      z += vz * step;
      const floor = ground.height(x, z) + radius;
      if (y <= floor) {
        landed ||= i * step;
        y = floor;
        const slopeX = slope(ground, x, z, 1, 0),
          slopeZ = slope(ground, x, z, 0, 1),
          n = Math.hypot(slopeX, 1, slopeZ);
        const into = -(vy - vx * slopeX - vz * slopeZ) / n;
        // Already leaving the ground, as when it clips the top of a rise.
        if (into > 0) {
          const { bounce, keep } = surfaceAt(ground, x, z);
          // Hard landings dent the turf and bounce less. Fitted by A. R. Penner.
          const hard = Math.min(into, 20);
          const out = bounce * (0.51 - 0.0375 * hard + 0.0009 * hard * hard) * into;
          const kept = mix(1, keep, Math.min(1, into));
          // Take away the speed into the ground, slow the rest, then add the bounce.
          rolling = out < 0.3;
          const push = rolling ? 0 : out;
          vx = kept * (vx - (into * slopeX) / n) - (push * slopeX) / n;
          vy = kept * (vy + into / n) + push / n;
          vz = kept * (vz - (into * slopeZ) / n) - (push * slopeZ) / n;
        }
      }
    } else {
      const slopeX = slope(ground, x, z, 1, 0),
        slopeZ = slope(ground, x, z, 0, 1);
      const { drag } = surfaceAt(ground, x, z);
      // A rolling ball gains 5/7 of what a sliding one would.
      const pull = ((5 / 7) * gravity) / (1 + slopeX * slopeX + slopeZ * slopeZ);
      vx -= pull * slopeX * step;
      vz -= pull * slopeZ * step;
      const v = Math.hypot(vx, vz);
      // It stops only where the ground is flat enough to hold it.
      if (v <= drag * step && pull * Math.hypot(slopeX, slopeZ) <= drag) break;
      const slowed = Math.max(0, 1 - (drag * step) / (v || 1));
      vx *= slowed;
      vz *= slowed;
      vy = vx * slopeX + vz * slopeZ;
      x += vx * step;
      z += vz * step;
      // Leave the ground where it falls away faster than the ball does.
      const free = y + vy * step - 0.5 * gravity * step * step;
      y = ground.height(x, z) + radius;
      if (y < free - 0.0001) {
        rolling = false;
        y = free;
        vy -= gravity * step;
      }
    }
    path.push(x, y, z);
  }
  return { path: new Float32Array(path), landed, stopped: (path.length / 3 - 1) * step };
}

// Rise per metre toward +x or +z.
function slope({ height }: Ground, x: number, z: number, dx: number, dz: number) {
  const reach = 0.05;
  return (
    (height(x + dx * reach, z + dz * reach) - height(x - dx * reach, z - dz * reach)) / (2 * reach)
  );
}

// Where the ball is this many seconds after the strike.
export function ballAt<P extends { set(x: number, y: number, z: number): unknown }>(
  { path }: Shot,
  seconds: number,
  out: P,
) {
  const last = path.length / 3 - 1,
    at = clamp(seconds / step, 0, last),
    i = Math.min(Math.floor(at), Math.max(0, last - 1)) * 3,
    j = Math.min(i + 3, last * 3),
    t = at - i / 3;
  out.set(
    mix(path[i], path[j], t),
    mix(path[i + 1], path[j + 1], t),
    mix(path[i + 2], path[j + 2], t),
  );
  return out;
}
