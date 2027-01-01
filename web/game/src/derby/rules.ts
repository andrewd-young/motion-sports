import { fly, touch, turn, type Ball, type Surface } from '../ball.ts';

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

// Degrees to the side that the ball goes for each second off time.
const pull = 265;
// How early and late a hit can be, in seconds, to go over this part of the wall.
export function window(target: number, left = false) {
  const middle = (target * 30 * (left ? -1 : 1)) / pull,
    half = 15 / pull;
  return [middle - half, middle + half] as const;
}

// The side of the field a fair ball went to, since a good pitch to pull is not "early".
const fields = ['Left field', 'Center field', 'Right field'] as const;
// Metres per second off the bat: what a pitch gives back off one that barely moves, and the
// most a swing can add. It adds 63% of that at the pace, in degrees per second. A phone is
// easier to hold on to in a moderate swing, so that can clear the wall, and a faster one
// always goes farther, by less and less. Fit this again to recorded baseball swings.
const rebound = 7.6,
  power = 50,
  pace = 430;
export const radius = 0.037;
// The ball is drawn larger than life, and turns as a ball of that size would. Then it does
// not skid as it rolls, and its backspin is slow enough to see.
export const drawnRadius = 0.23;
const rpm = (radius * Math.PI) / 30,
  density = 0.0174,
  air = {
    drag: (spin: number) => 0.3 + (0.029 * spin) / (1000 * rpm),
    lift: (ratio: number) => 1 / (2.32 + 0.4 / ratio),
  };
const grass: Surface = { bounce: 0.5, soft: 0.012, grip: 0.4, drag: 3 },
  dirt: Surface = { bounce: 0.55, soft: 0.012, grip: 0.45, drag: 2 },
  boards: Surface = { bounce: 0.35, soft: 0, grip: 0.4, drag: 0 };
// From the face of the wall to the back of its posts.
const wallDepth = 0.3;
// Seconds a ball rolls freely once it lands. Then the ground slows it more and more, so one
// circling in a hollow or creeping down a bank does not hold up the game.
const patience = 6,
  // Room for any flight.
  longest = 30;

// Matches the dirt painted in diamond.glsl.
function surfaceAt(x: number, z: number) {
  const plate = Math.hypot(x, z),
    mound = Math.hypot(x, z + 18.44),
    diamond = (Math.abs(x) + Math.abs(z + 19.4)) * Math.SQRT1_2,
    foul = (Math.abs(x) + z) * Math.SQRT1_2;
  return plate < 4 ||
    mound < 2.75 ||
    Math.abs(diamond - 13.72) < 1.55 ||
    (mound < 28 && diamond > 15) ||
    (Math.abs(plate - 98) < 2.6 && foul < 3)
    ? dirt
    : grass;
}

// Used again for every hit.
const points = new Float32Array(3 * (longest / step + 1)),
  turns = new Float32Array(4 * (longest / step + 1)),
  normal = { x: 0, y: 1, z: 0 };

// Metres from where the ball was a second ago.
function moved(frame: number, { x, y, z }: Ball) {
  const k = 3 * Math.max(0, frame - Math.round(1 / step));
  return Math.hypot(x - points[k], y - points[k + 1], z - points[k + 2]);
}

// Error in seconds from the plate. The barrel pulls early contact to left field. Under
// runs from -1, where the barrel topped the ball, to 1, where it cut beneath it.
// The whole flight is worked out at once, until the ball is at rest or in the water.
export function hit(
  index: number,
  error: number,
  speed: number,
  ground: (x: number, z: number) => number = () => 0,
  water: (x: number, z: number) => number = () => -Infinity,
  contact = { y: 1, z: 0, under: 0 },
  // A left-handed batter pulls to the right.
  left = false,
) {
  const degrees = error * (left ? -pull : pull),
    angle = (degrees * Math.PI) / 180;
  if (Math.abs(error) > 0.22) return { result: miss(error < 0 ? 'Early' : 'Late') };
  const { under } = contact;
  // Off time or off center, the ball comes off slower.
  const exit =
    (rebound + power * (1 - Math.exp(-speed / pace))) *
    (1 - 6 * error * error) *
    (1 - 0.3 * under * under);
  const loft = ((28 + 30 * under) * Math.PI) / 180,
    backspin = (2000 + 2500 * under) * rpm;
  const ball: Ball = {
    x: 0,
    y: contact.y,
    z: contact.z,
    vx: exit * Math.cos(loft) * Math.sin(angle),
    vy: exit * Math.sin(loft),
    vz: -exit * Math.cos(loft) * Math.cos(angle),
    sx: backspin * Math.cos(angle),
    sy: 0,
    sz: backspin * Math.sin(angle),
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
  };
  // How far it would carry over a level field, whatever it really hits.
  const free = { ...ball };
  while (free.y > radius) fly(free, density, air, step);
  const carry = Math.hypot(free.x, free.z);

  const foul = Math.abs(degrees) > 45;
  let cleared = false,
    wall = false,
    hopped = false,
    wet = false,
    resting = false,
    // Metres above the wall as the ball got there, for a fair ball that did.
    margin: number | undefined,
    landed = Infinity,
    // When everyone can see what it was.
    called = Infinity,
    away = Math.hypot(ball.x, ball.z),
    frame = 0;
  for (; ; frame++) {
    points[3 * frame] = ball.x;
    points[3 * frame + 1] = ball.y;
    points[3 * frame + 2] = ball.z;
    turns[4 * frame] = ball.qx;
    turns[4 * frame + 1] = ball.qy;
    turns[4 * frame + 2] = ball.qz;
    turns[4 * frame + 3] = ball.qw;
    if (resting || wet || frame >= longest / step) break;
    const time = (frame + 1) * step,
      flying = landed === Infinity,
      last = away,
      { x, z } = ball;
    fly(ball, density, air, step);
    away = Math.hypot(ball.x, ball.z);
    if (!foul && last < fence !== away < fence) {
      const over = ball.y - radius - wallHeight,
        out = last < fence;
      if (out && flying && !wall) margin = over;
      if (over > 0) {
        // Only a ball that has not touched the field counts.
        if (out && !wall) {
          if (flying) cleared = true;
          else hopped ||= !cleared;
          called = Math.min(called, time + 8 * step);
        }
      } else {
        if (out && flying) {
          wall = true;
          called = time;
        }
        normal.x = ((out ? -1 : 1) * ball.x) / away;
        normal.y = 0;
        normal.z = ((out ? -1 : 1) * ball.z) / away;
        const to = out ? fence - radius : fence + wallDepth + radius;
        ball.x *= to / away;
        ball.z *= to / away;
        away = to;
        touch(ball, normal, boards, step);
      }
    }
    const land = ground(ball.x, ball.z),
      level = water(ball.x, ball.z);
    if (level > land && ball.y <= level) {
      // Into the face of a waterfall it goes in where it hit, not up at the brim.
      if (level - ball.y < 0.5) ball.y = level;
      wet = true;
    } else if (ball.y <= land + radius) {
      const across = (ground(ball.x + 0.1, ball.z) - ground(ball.x - 0.1, ball.z)) / 0.2,
        along = (ground(ball.x, ball.z + 0.1) - ground(ball.x, ball.z - 0.1)) / 0.2;
      normal.y = 1 / Math.hypot(across, 1, along);
      normal.x = -across * normal.y;
      normal.z = -along * normal.y;
      // Against a cliff it bounces from where it hit, rather than up onto the top.
      if (land + radius - ball.y > 0.5) {
        ball.x = x;
        ball.y = points[3 * frame + 1];
        ball.z = z;
        away = last;
      } else ball.y = land + radius;
      const slowing = 1 + Math.max(0, time - landed - patience);
      resting =
        touch(ball, normal, surfaceAt(ball.x, ball.z), step, slowing) ||
        // Caught in a cleft, where it might rattle on without getting anywhere.
        (time - landed > patience + 2 && moved(frame, ball) < 1);
    }
    if ((wet || ball.y <= land + radius) && flying) landed = time;
    turn(ball, drawnRadius, step);
  }
  // A ball that hopped the wall is not called before it does.
  if (!hopped) called = Math.min(called, landed);
  const bonus = cleared && sector(degrees) === pitches[index].target;
  const scored = cleared ? (bonus ? 2 : 1) * (index === pitches.length - 1 ? 2 : 1) : 0;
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
    points: scored,
    bonus,
    timing: foul ? (error < 0 ? 'Early' : 'Late') : fields[sector(degrees) + 1],
  };
  return {
    result,
    flight: {
      // Center of the ball as x, y, z at every step, from the bat to rest.
      path: points.slice(0, 3 * (frame + 1)),
      // Which way up the ball is at every step, as quaternions.
      turns: turns.slice(0, 4 * (frame + 1)),
      stopped: frame * step,
      landed,
      called,
      wet,
      margin,
    },
  };
}
