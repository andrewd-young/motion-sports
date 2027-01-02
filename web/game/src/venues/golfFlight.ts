import type { Venue } from '../graphics/venue';
import { treeContact } from './golfTrees.ts';
import type { Strike } from './golfSwing';

// How a golf ball leaves the club, flies, bounces and rolls. No rendering, and
// nothing random: the same strike on the same ground always gives the same shot.

export const radius = 0.0214;
const degrees = Math.PI / 180;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface Launch {
  // Metres per second off the club.
  speed: number;
  // Radians above level.
  loft: number;
  // Backspin in radians a second, and how far it leans over in radians. Positive
  // bends right.
  spin: number;
  tilt: number;
}

export interface Club {
  name: string;
  // Degrees above level the ball leaves, then metres per second and turns per
  // minute off a full swing.
  loft: number;
  speed: number;
  spin: number;
}
// The driver needs a teed ball.
export const driver: Club = { name: 'Driver', loft: 12.5, speed: 67.8, spin: 2800 };
// A usual full swing goes about 230 m with the driver, 210 m with the wood and 190 m
// with the 4 iron, then about 15 m less with each club. The putter rolls the ball.
export const clubs: readonly Club[] = [
  driver,
  { name: '3 wood', loft: 12.5, speed: 62.3, spin: 3800 },
  { name: '4 iron', loft: 13.5, speed: 58.7, spin: 5000 },
  { name: '5 iron', loft: 15, speed: 55.9, spin: 5600 },
  { name: '6 iron', loft: 17, speed: 53, spin: 6300 },
  { name: '7 iron', loft: 19, speed: 49.9, spin: 7100 },
  { name: '8 iron', loft: 22, speed: 46.8, spin: 8000 },
  { name: '9 iron', loft: 25, speed: 43.7, spin: 8600 },
  { name: 'Pitching wedge', loft: 29, speed: 40.8, spin: 9300 },
  { name: 'Gap wedge', loft: 33, speed: 37.4, spin: 9600 },
  { name: 'Sand wedge', loft: 38, speed: 34, spin: 9900 },
  { name: 'Lob wedge', loft: 44, speed: 29.6, spin: 10000 },
];
export const putter: Club = { name: 'Putter', loft: 0, speed: 0, spin: 0 };
// Ball speed grows with this power of how fast the club turns, whichever club it is, so
// every stroke forgives a slip in speed alike. Ten percent still costs a putt about 15% of
// its distance, against 8 to 10% for a full swing.
const gain = 0.75;
// Metres per second off the putter at 100 degrees a second. Set so the club goes back about
// as far as a real putter: near 15° for 3 m and 35° for 12 m. Swinging a phone with nothing
// to hit, the recorded putts went back two or three times that.
const putted = 2.8;
export const puttSpeed = (turn: number) => putted * (turn / 100) ** gain;
// How fast to turn the putter for a ball speed.
export const puttTurn = (speed: number) => 100 * (speed / putted) ** (1 / gain);
// A full swing starts the ball the way the club was moving, misses and all. Recorded swings
// vary by about 4° either way, and a tenth of that decides a long putt, so a putt takes only
// this share of it.
export const puttSteer = 0.2;

// Every number that turns a swing into a shot. Tuned on one player's swings, so
// expect to change them: full swings turn 590-830°/s from 210-280° back, half
// swings 440-630°/s from 110-150°.
// Power is the share of ball speed the lie leaves.
// Going back further than this adds no distance.
const enough = 200;
export function launch({ backswing, speed, curve }: Strike, club: Club, power = 1): Launch {
  const fastest = Math.min(speed, 900);
  // Length of backswing sets most of the distance, because full and half swings
  // can be equally fast. A rushed full swing still goes long and a lazy one short.
  const size = Math.min(1, backswing / enough) ** 0.7;
  const struck = power * size * (fastest / 700) ** gain;
  return {
    speed: club.loft ? club.speed * struck : power * puttSpeed(fastest),
    spin: club.spin * struck * (Math.PI / 30),
    loft: club.loft * degrees,
    // The curve is capped at 30, which bends a full shot 15 to 20 m.
    tilt: 0.38 * curve * degrees,
  };
}

export interface Surface {
  name: string;
  // Share of ball speed left to a shot played from here.
  power: number;
  // Share of a normal turf bounce, and of the forward speed kept in a hard one.
  bounce: number;
  keep: number;
  // Limit on the impulse from grip, as a share of the normal impulse.
  grip: number;
  // Slowing while rolling, in m/s².
  drag: number;
}
export const green: Surface = {
  name: 'Green',
  power: 1,
  bounce: 1,
  keep: 0.55,
  grip: 0.45,
  drag: 0.6,
};
const fairway: Surface = { name: 'Fairway', power: 1, bounce: 1, keep: 0.5, grip: 0.43, drag: 1.2 },
  rough: Surface = { name: 'Rough', power: 0.87, bounce: 0.6, keep: 0.35, grip: 0.27, drag: 3.5 },
  rock: Surface = { name: 'Rock', power: 0.8, bounce: 1.3, keep: 0.75, grip: 0.15, drag: 2 },
  sand: Surface = { name: 'Sand', power: 0.75, bounce: 0.1, keep: 0.1, grip: 0.12, drag: 12 };

// Radius and depth of the hole.
export const cup = 0.054,
  cupDepth = 0.1;
// The fastest roll that still drops from dead centre.
const dropping = 2,
  dropTime = 0.15,
  // Share of the upward kick from the far lip that the turf does not soak up.
  kick = 0.5;

export type Ground = Pick<Venue, 'height' | 'surfaces' | 'rock' | 'waterline'> &
  Partial<Pick<Venue, 'trees'>> & { treeHeight?: Venue['height'] };

// Edges match the paint in golf.glsl, where a collar of fairway rings the green.
export function surfaceAt(ground: Ground, x: number, z: number) {
  const [mown, putting, bunker] = ground.surfaces(x, z);
  if (bunker < 0) return sand;
  if (putting < 0) return green;
  if (Math.min(mown, putting - 1.2) < 0) return fairway;
  return ground.rock && ground.rock.edge(x, z) < 0 ? rock : rough;
}

const gravity = 9.81;
// A rolling ball gains 5/7 of what a sliding one would.
export const rollingPull = (5 / 7) * gravity;

export const step = 1 / 120;
// Give up on a ball that never settles.
const longest = 60 / step,
  // Half the air's density times the ball's cross-section, over its mass.
  air = 0.0191,
  // Share of its spin a ball loses per metre. Smits and Smith (1994).
  spinLoss = 0.001;

// Drag and lift for a dimpled ball, from its speed and the speed its spin gives the
// surface. A slowing ball keeps most of its spin, so lift holds it up late in the
// flight, then drag drops it steeply. The curves are from Lyu et al. (2018) and
// Bearman and Harvey (1976), who show drag rising with spin, and below about 28 m/s
// as air stops clinging to the dimples. The first numbers trim them to Trackman's
// tour averages: an 8 iron carries 146 m, peaks at 28 m and lands at 50°.
function airflow(speed: number, surface: number) {
  const s = Math.min(1, surface / (speed || 1));
  const lift = s < 0.25 ? s * (1.99 - 3.255 * s) : 0.294 + 0.3625 * (s - 0.25);
  const slow = 0.275 / (1 + Math.exp((speed - 27.7) / 1.73));
  return {
    lift: 0.86 * lift,
    drag: 0.95 * (0.225 + slow + 0.18 * (1 - Math.exp(-3 * s * s))),
  };
}

export interface Shot {
  // Centre of the ball as x, y, z at every step, from the club to rest.
  path: Float32Array;
  // Seconds until it first touches the ground, or 0 for a putt, and until it stops.
  landed: number;
  stopped: number;
  // Speed into the surface at first ground contact, in m/s.
  impactSpeed?: number;
  holed: boolean;
  // Whether it ended in water.
  wet: boolean;
  // Seconds to the first deflection off wood.
  struckTree?: number;
}

const calm = [0, 0] as const;

// Work out a whole shot at once. Playing it back afterward gives the same result
// at any frame rate, and the camera knows where the ball will land. Heading is in
// radians, 0 toward -z and turning to +x. Wind is in metres per second along x and z,
// and moves only a ball struck into the air.
export function fly(
  ground: Ground,
  from: readonly [x: number, y: number, z: number],
  { speed, loft, spin, tilt }: Launch,
  heading = 0,
  hole?: readonly [x: number, z: number],
  [windX, windZ]: readonly [x: number, z: number] = calm,
): Shot {
  let [x, y, z] = from;
  let vx = speed * Math.cos(loft) * Math.sin(heading),
    vy = speed * Math.sin(loft),
    vz = -speed * Math.cos(loft) * Math.cos(heading);
  let impactSpeed: number | undefined;
  // A putt rolls from the start. Dropping off the peg would take half its speed.
  let landed = 0,
    rolling = loft === 0,
    turning = spin * radius,
    // Seconds spent over the hole by a ball too fast to drop.
    over = 0,
    holed = false,
    wet = false;
  if (rolling) y = ground.height(x, z) + radius;
  const path = [x, y, z];

  const contact = ground.trees?.length
    ? treeContact(ground.trees, ground.treeHeight ?? ground.height, radius)
    : undefined;
  let struckTree: number | undefined;
  function advance(i: number, slopeX = 0, slopeZ = 0) {
    let left = step,
      level = y;
    // Sweep the rest of the step after a rebound, bounding work at branch forks.
    for (let bounce = 0; bounce < 4; bounce++) {
      // A bough flexes under a slow ball and lets it drop through.
      const hit = contact?.(
        x,
        level,
        z,
        vx * left,
        vy * left,
        vz * left,
        vx * vx + vy * vy + vz * vz > 1,
      );
      const dt = (hit?.at ?? 1) * left;
      x += vx * dt;
      level += vy * dt;
      if (!rolling) y = level;
      z += vz * dt;
      if (!hit) return;
      vx *= hit.drag;
      vy *= hit.drag;
      vz *= hit.drag;
      if (hit.at === 1) return;
      left -= dt;
      const n = hit.normal;
      if (rolling) n.set(n.x + n.y * slopeX, 0, n.z + n.y * slopeZ).normalize();
      const into = -(vx * n.x + vy * n.y + vz * n.z);
      if (into <= 0) return;
      struckTree ??= i * step - left;
      // Thinner branches yield more. A glancing blow keeps most of its speed.
      const firm = hit.branch ? Math.min(1, hit.width / 0.14) : 1;
      const keep = 1 - 0.23 * firm;
      const push = into * 1.15 * firm;
      vx = vx * keep + push * n.x;
      vz = vz * keep + push * n.z;
      vy = rolling ? vx * slopeX + vz * slopeZ : vy * keep + push * n.y;
      turning *= keep;
    }
  }

  for (let i = 1; i <= longest; i++) {
    if (!rolling) {
      // The air acts on the ball's speed through it, which wind changes. Putts hop off
      // an edge too low and briefly for it to matter.
      const alongX = loft ? vx - windX : vx,
        alongZ = loft ? vz - windZ : vz,
        v = Math.hypot(alongX, vy, alongZ),
        level = Math.hypot(alongX, alongZ) || 1;
      // Lift acts square to the flight: up, leaning to the side with the spin.
      const { lift, drag } = airflow(v, turning);
      const up = air * lift * v * v * Math.cos(tilt),
        side = air * lift * v * v * Math.sin(tilt),
        slow = air * drag * v;
      turning *= 1 - spinLoss * v * step;
      const rise = vy / (v || 1);
      vx += (-slow * alongX - (up * rise * alongX) / level - (side * alongZ) / level) * step;
      vy += (-slow * vy + (up * level) / (v || 1) - gravity) * step;
      vz += (-slow * alongZ - (up * rise * alongZ) / level + (side * alongX) / level) * step;
      advance(i);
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
          if (loft) impactSpeed ??= into;
          const { bounce, keep, grip } = surfaceAt(ground, x, z);
          // Hard landings dent the turf and bounce less. Fitted by A. R. Penner.
          const hard = Math.min(into, 20);
          const out = bounce * (0.51 - 0.0375 * hard + 0.0009 * hard * hard) * into;
          rolling = out < 0.3;
          const push = rolling ? 0 : out;
          // Resolve the velocity along the landing surface.
          vx -= (into * slopeX) / n;
          vy += into / n;
          vz -= (into * slopeZ) / n;
          let kept = mix(1, keep, Math.min(1, into));
          if (turning > 0) {
            // Backspin adds to the slip at the contact point. For a solid sphere
            // friction takes 2/7 of that slip out of translation and 5/7 out of
            // rotation. Apply only braking beyond the usual loss to the turf.
            const along = Math.hypot(vx, vy, vz);
            const slip = along + turning * Math.max(0, Math.cos(tilt));
            // Limit the bite to the available grip and stop short of reversing the roll.
            const brake = Math.min((2 / 7) * slip, grip * (into + push), along);
            if (along > 0) kept = Math.min(kept, 1 - brake / along);
            turning = Math.max(0, turning - 2.5 * brake);
          }
          vx = kept * vx - (push * slopeX) / n;
          vy = kept * vy + push / n;
          vz = kept * vz - (push * slopeZ) / n;
        }
      }
    } else {
      const slopeX = slope(ground, x, z, 1, 0),
        slopeZ = slope(ground, x, z, 0, 1);
      const { drag } = surfaceAt(ground, x, z);
      const pull = rollingPull / (1 + slopeX * slopeX + slopeZ * slopeZ);
      vx -= pull * slopeX * step;
      vz -= pull * slopeZ * step;
      const v = Math.hypot(vx, vz);
      // It stops only where the ground is flat enough to hold it.
      if (v <= drag * step && pull * Math.hypot(slopeX, slopeZ) <= drag) break;
      const slowed = Math.max(0, 1 - (drag * step) / (v || 1));
      vx *= slowed;
      vz *= slowed;
      vy = vx * slopeX + vz * slopeZ;
      advance(i, slopeX, slopeZ);
      // A trunk can hold the ball on a slope too steep for turf alone.
      const tenth = Math.round(0.1 / step);
      if (struckTree !== undefined && i >= tenth && Math.hypot(vx, vz) < 0.05) {
        const then = path.length - 3 * tenth;
        if (Math.hypot(x - path[then], z - path[then + 2]) < 0.0005) break;
      }
      if (hole) {
        const inX = hole[0] - x,
          inZ = hole[1] - z,
          pace = Math.hypot(vx, vz) || 1;
        // How far the ball is short of the middle, how far to the side it passes, and
        // half the width of the hole along its line.
        const short = (inX * vx + inZ * vz) / pace,
          aside = (inX * vz - inZ * vx) / pace,
          half = Math.sqrt(Math.max(0, cup * cup - aside * aside));
        if (Math.hypot(inX, inZ) < cup) {
          // Off centre there is less of the hole to fall into.
          if (!over && v < (dropping * half) / cup) {
            holed = true;
            const drops = Math.round(dropTime / step);
            for (let k = 1; k <= drops; k++) {
              const t = k / drops;
              path.push(mix(x, hole[0], t), y - cupDepth * t * t, mix(z, hole[1], t));
            }
            break;
          }
          // Too fast to drop, but it sinks a little on the way across.
          over += step;
          y = ground.height(x, z) + radius - 0.5 * gravity * over * over;
          path.push(x, y, z);
          continue;
        }
        over = 0;
        if (half && short <= -half && short + pace * step > -half) {
          // It meets the far lip below its middle, which takes speed off, knocks an off
          // centre ball aside and kicks it up. The lower it sank, the harder it hits.
          // A step is long next to the hole, so go back to where and when it met.
          const toX = (aside * vz - half * vx) / pace,
            toZ = (-aside * vx - half * vz) / pace,
            fall = (-gravity * 2 * half) / pace,
            sunk = Math.min(0.7 * radius, (fall * fall) / (2 * gravity)),
            upward = 1 - sunk / radius,
            inward = Math.sqrt(1 - upward * upward) / cup;
          const hit = Math.max(0, -(inward * (vx * toX + vz * toZ) + upward * fall));
          vx += hit * inward * toX;
          vz += hit * inward * toZ;
          vy = vx * slopeX + vz * slopeZ + kick * Math.max(0, fall + hit * upward);
          x = hole[0] - toX;
          z = hole[1] - toZ;
          y = ground.height(x, z) + radius;
          rolling = false;
          path.push(x, y, z);
          continue;
        }
      }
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
    // Water takes the ball as soon as its middle is under.
    if (ground.waterline && y < ground.waterline(x, z)) {
      wet = true;
      landed ||= i * step;
      break;
    }
  }
  return {
    path: new Float32Array(path),
    landed: loft ? landed : 0,
    stopped: (path.length / 3 - 1) * step,
    holed,
    wet,
    ...(impactSpeed !== undefined && { impactSpeed }),
    ...(struckTree !== undefined && { struckTree }),
  };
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
