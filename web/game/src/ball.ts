// How a ball flies, bounces and rolls. No rendering, and nothing about any one sport.
// Metres, seconds, Y up. Every function changes the one ball it is given, so a whole
// flight can be worked out without allocating anything per step.

const gravity = 9.81;
// Below this speed into the ground, in m/s, a ball stays down and rolls.
const settle = 0.6;

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  // How fast it spins about each axis, as the speed of its surface in m/s. A ball that
  // rolls without slipping has as much of this as it has speed.
  sx: number;
  sy: number;
  sz: number;
  // Which way up it is, as a quaternion, for drawing.
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface Surface {
  // Share of the speed into the surface that comes back, and how much of that share is
  // lost for each m/s of a harder landing, down to half.
  bounce: number;
  soft: number;
  // Limit on the impulse from grip, as a share of the impulse into the surface.
  grip: number;
  // Slowing while rolling, in m/s².
  drag: number;
}

// A direction to bounce along. Filled in by the caller and used again.
export interface Normal {
  x: number;
  y: number;
  z: number;
}

// One step through the air. Density is the drag per metre for a coefficient of 1: half
// the air's density times the ball's cross-section, over its mass. Lift pushes square to
// both the spin axis and the travel: up for backspin, down for topspin.
export function fly(
  b: Ball,
  density: number,
  coefficients: { drag: (spin: number) => number; lift: (ratio: number) => number },
  step: number,
) {
  const speed = Math.hypot(b.vx, b.vy, b.vz),
    spin = Math.hypot(b.sx, b.sy, b.sz);
  const drag = density * coefficients.drag(spin) * speed,
    lift = spin && speed ? (density * coefficients.lift(spin / speed) * speed) / spin : 0;
  const ax = lift * (b.sy * b.vz - b.sz * b.vy) - drag * b.vx,
    ay = lift * (b.sz * b.vx - b.sx * b.vz) - drag * b.vy - gravity,
    az = lift * (b.sx * b.vy - b.sy * b.vx) - drag * b.vz;
  b.vx += step * ax;
  b.vy += step * ay;
  b.vz += step * az;
  b.x += step * b.vx;
  b.y += step * b.vy;
  b.z += step * b.vz;
}

// Friction against a surface, up to a limit in m/s. It slows the slipping and turns the
// ball toward rolling. A solid ball stops slipping after 2/7 of the slip. Returns whether
// it now rolls.
function rub(b: Ball, n: Normal, limit: number) {
  const into = b.vx * n.x + b.vy * n.y + b.vz * n.z;
  const x = b.vx - into * n.x - (b.sy * n.z - b.sz * n.y),
    y = b.vy - into * n.y - (b.sz * n.x - b.sx * n.z),
    z = b.vz - into * n.z - (b.sx * n.y - b.sy * n.x);
  const slip = Math.hypot(x, y, z),
    rolls = limit >= (2 / 7) * slip,
    share = rolls ? 2 / 7 : limit / slip;
  b.vx -= share * x;
  b.vy -= share * y;
  b.vz -= share * z;
  b.sx += 2.5 * share * (n.y * z - n.z * y);
  b.sy += 2.5 * share * (n.z * x - n.x * z);
  b.sz += 2.5 * share * (n.x * y - n.y * x);
  return rolls;
}

// Touch a surface: bounce off it, or roll along it if the ball barely came down. Returns
// whether the ball has come to rest. Slowing multiplies the drag of rolling.
export function touch(b: Ball, n: Normal, surface: Surface, step: number, slowing = 1) {
  const into = -(b.vx * n.x + b.vy * n.y + b.vz * n.z);
  if (into <= 0) return false;
  const back = into > settle ? surface.bounce * Math.max(0.5, 1 - surface.soft * into) : 0,
    impulse = (1 + back) * into;
  b.vx += impulse * n.x;
  b.vy += impulse * n.y;
  b.vz += impulse * n.z;
  if (!rub(b, n, surface.grip * impulse) || back) return false;
  const drag = surface.drag * slowing,
    speed = Math.hypot(b.vx, b.vy, b.vz),
    left = Math.max(0, speed - drag * step);
  // A ball turning back on a steep bank is still for a moment, but does not stay there.
  // One that rolls gains 5/7 of what a sliding one would.
  const holds = (5 / 7) * gravity * Math.sqrt(Math.max(0, 1 - n.y * n.y)) <= drag;
  const keep = speed ? left / speed : 0;
  b.vx *= keep;
  b.vy *= keep;
  b.vz *= keep;
  b.sx *= keep;
  b.sy *= keep;
  b.sz *= keep;
  return n.y > 0 && !left && holds;
}

// Turn the ball by its spin for one step, as drawn with this radius.
export function turn(b: Ball, radius: number, step: number) {
  const spin = Math.hypot(b.sx, b.sy, b.sz);
  if (!spin) return;
  const half = (spin * step) / (2 * radius),
    s = Math.sin(half) / spin,
    c = Math.cos(half),
    x = s * b.sx,
    y = s * b.sy,
    z = s * b.sz;
  const { qx, qy, qz, qw } = b;
  b.qx = c * qx + x * qw + y * qz - z * qy;
  b.qy = c * qy + y * qw + z * qx - x * qz;
  b.qz = c * qz + z * qw + x * qy - y * qx;
  b.qw = c * qw - x * qx - y * qy - z * qz;
}
