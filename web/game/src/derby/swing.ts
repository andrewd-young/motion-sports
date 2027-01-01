import * as T from 'three';

// The slowest turn that can put the ball in play, in degrees a second. Few people swing a
// phone as hard as a bat.
const driveSpeed = 220;
// The most the hands move, in metres, for each radian the bat turns, and in metres
// a second however fast it turns.
const reach = 1,
  fastest = 14;
const up = new T.Vector3(0, 1, 0);

// Ease the last few metres so a player can read the pitch at the plate.
export function pitchAt(error: number, duration: number, ball: T.Vector3) {
  const remain = Math.min(1, -error / duration);
  const u = 1 - remain * (0.2 + 0.8 * Math.abs(remain));
  ball.set(0, 1 + 2.1 * u * (1 - u), 18.44 * (u - 1));
  return 0.071 + 0.095 * Math.max(0, 1 - u);
}

// The outline of the bat from the knob up: distance along it, then radius.
export const barrel = { from: 0.49, to: 0.855, radius: 0.035 };
export const batProfile = [
  [0, 0.022],
  [0.022, 0.022],
  [0.03, 0.014],
  [0.3, 0.015],
  [barrel.from, 0.031],
  [0.6, barrel.radius],
  [0.84, barrel.radius],
  [barrel.to, 0.029],
  [barrel.to, 0],
] as const;

const degrees = Math.PI / 180;

// A phone knows how it is turned but not where it is, so the hands follow from how
// far the bat has turned: negative going back, 0 square across the plate and
// positive toward the pitcher. Each row is that turn in degrees, then where a
// right-handed batter's hands are.
const path = [
  [-130, -1.0, 1.36, 0.6],
  [-90, -0.93, 1.24, 0.44],
  [-45, -0.82, 1.11, 0.17],
  [-25, -0.75, 1.025, 0.08],
  [0, -0.73, 1, 0],
  [25, -0.745, 1.022, -0.075],
  [50, -0.8, 1.16, -0.18],
  [110, -0.89, 1.28, -0.35],
  [180, -1.08, 1.4, -0.32],
  [240, -1.18, 1.48, -0.14],
];
const curve = new T.CubicInterpolant(
  new Float32Array(path.map(([turn]) => turn * degrees)),
  new Float32Array(path.flatMap(([, ...hands]) => hands)),
  3,
);
// Slow toward both ends, where the hands stop however far the bat goes on.
curve.settings = { endingStart: T.ZeroSlopeEnding, endingEnd: T.ZeroSlopeEnding };
// Where the hands wait for a pitch, with the bat upright.
const stance = new T.Vector3(-1, 1.42, 0.56);
// A turn midway through the ones that come before a swing. Without a recent turn to
// follow, the bat is taken to be within half a turn of this.
const home = -40 * degrees;

// How far along the bat the ball should meet it, and how high the barrel then points, as
// a sine: 10 degrees down. A real bat dips 30 or so, and bent arms tip a phone up.
const sweet = 0.73,
  natural = -0.17,
  // A batter lifts or drops the hands to get the barrel to the ball, which a phone cannot
  // tell. This share of the barrel's tilt is taken up that way. The rest still counts.
  matched = 0.88,
  // Arms only reach so far. Past these tilts, about 40 degrees down and 37 up, none of it is.
  lowest = -0.64,
  highest = 0.6;

function place(direction: T.Vector3, turn: number, hands: T.Vector3) {
  hands.fromArray(curve.evaluate(turn));
  const zone = T.MathUtils.smoothstep(Math.cos(turn), 0.45, 1);
  hands.x += zone * sweet * (1 - Math.hypot(direction.x, direction.z));
  hands.y -=
    zone *
    sweet *
    (natural + matched * (T.MathUtils.clamp(direction.y, lowest, highest) - natural));
  // The bat rises to the stance before a swing, but over the shoulder after one. Nearer the
  // zone it may point up because the arms are bent, so only a more upright one does.
  const near = T.MathUtils.smoothstep(turn, -70 * degrees, -35 * degrees),
    upright =
      T.MathUtils.smoothstep(direction.y, 0.34 + 0.3 * near, 0.8 + 0.14 * near) *
      (1 - T.MathUtils.smoothstep(turn, 20 * degrees, 80 * degrees));
  hands.lerp(stance, upright);
}

// A bat followed from pose to pose, because a full swing turns past 180°.
function follower() {
  const direction = new T.Vector3(0, 1, 0),
    hands = new T.Vector3(),
    target = new T.Vector3();
  let turn = home,
    // Seconds the bat has moved slowly.
    calm = 0,
    lost = true;
  return {
    direction,
    hands,
    // Expect a new stance. The hands glide to it, or start there if nobody sees them.
    restart(unseen: boolean) {
      turn = home;
      calm = 0;
      lost ||= unseen;
    },
    follow(to: T.Vector3, seconds: number) {
      if (seconds > 0.3) {
        turn = home;
        calm = 0;
        lost = true;
      }
      const moved = direction.angleTo(to);
      direction.copy(to);
      calm = moved < 150 * degrees * seconds ? calm + seconds : 0;
      // Near vertical the heading means nothing, so keep the last turn.
      if (Math.hypot(to.x, to.z) > 0.34) {
        const change = Math.atan2(-to.z, to.x) - turn;
        turn += Math.atan2(Math.sin(change), Math.cos(change));
        // A finish and a load can point the same way. Resting there, or going round
        // again, makes it a load.
        if (turn > (calm > 1 ? 180 : 300) * degrees) turn -= 2 * Math.PI;
        else if (turn < -240 * degrees) turn += 2 * Math.PI;
      } else if (calm > 0.1) turn = home;
      place(to, turn, target);
      // The hands never outrun the bat. They drift over if it is still.
      const away = hands.distanceTo(target),
        most = lost ? Infinity : Math.min(fastest * seconds, 1.5 * seconds + reach * moved);
      if (away > most) hands.lerp(target, most / away);
      else hands.copy(target);
      lost = false;
    },
  };
}

export function batSwing() {
  const stance = new T.Quaternion(),
    rotation = new T.Quaternion(),
    direction = new T.Vector3(),
    from = new T.Vector3(),
    along = new T.Vector3(),
    // The bat on screen follows predicted poses, and the one that hits measured ones.
    shown = follower(),
    actual = follower(),
    ball = new T.Vector3(),
    relative = new T.Vector3();
  // Another player's swing is read as the mirror image of a right-handed one.
  let left = false,
    feedback = 'No swing',
    last = -Infinity,
    back = false;
  const mirrored = new T.Quaternion();
  // Left and right of the plate change places, and with them every turn but a nod.
  const mirror = (phone: T.Quaternion) =>
    left ? mirrored.set(phone.x, -phone.y, -phone.z, phone.w) : phone;
  return {
    feedback: () => feedback,
    hand(lefty: boolean) {
      if (lefty !== left) shown.restart(true);
      left = lefty;
    },
    // The phone points across the plate. Only its heading is taken from this. Gravity
    // already tells how far the bat tilts, and the phone's top edge is the barrel's.
    calibrate(phone: T.Quaternion) {
      direction.copy(up).applyQuaternion(mirror(phone));
      if (Math.hypot(direction.x, direction.z) > 0.1)
        stance.setFromAxisAngle(up, Math.atan2(direction.z, direction.x));
      shown.restart(false);
      actual.restart(true);
      feedback = 'No swing';
      last = -Infinity;
      back = false;
    },
    // Place the bat for a frame, this many seconds after the last.
    draw(phone: T.Quaternion, bat: T.Object3D, seconds = 1 / 60) {
      rotation.multiplyQuaternions(stance, mirror(phone));
      direction.copy(up).applyQuaternion(rotation);
      shown.follow(direction, seconds);
      bat.quaternion.copy(mirror(rotation));
      bat.position.copy(shown.hands);
      if (left) bat.position.x *= -1;
    },
    // Sweep the barrel between measured poses. Predictions are only for drawing.
    read(phone: T.Quaternion, time: number, error: number, duration: number, turn: number) {
      rotation.multiplyQuaternions(stance, mirror(phone));
      direction.copy(up).applyQuaternion(rotation);
      const dt = (time - last) / 1000;
      last = time;
      from.copy(actual.direction);
      const steady = dt > 0 && dt <= 0.085;
      if (!steady) back = false;
      if (direction.z > 0.3) back = true;
      // Orientation samples sometimes jump. Limit the barrel's forward
      // speed to the total angular speed measured by the gyroscope. A tilted barrel
      // reaches less far out, so the same turn moves it less.
      const flat = Math.hypot(direction.x, direction.z),
        speed = Math.min(turn, (((from.z - direction.z) / dt) * 180) / Math.PI / flat);
      if (back && steady && speed >= 95 && from.z > 0 && direction.z <= 0 && direction.x > 0) {
        feedback =
          speed < driveSpeed
            ? 'Too slow'
            : error < -0.16
              ? 'Early'
              : error > 0.16
                ? 'Late'
                : direction.y > natural
                  ? 'Too high'
                  : 'Too low';
      }
      // Short settling movements and practice waggles can pass through the
      // zone. Only a drive can put the ball in play.
      const driving = back && steady && speed >= driveSpeed && Math.abs(error) <= 0.33;
      const steps = steady ? Math.ceil(dt / 0.003) : 1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        along.lerpVectors(from, direction, t).normalize();
        actual.follow(along, Math.max(0, dt) / steps);
        if (!driving) continue;
        const at = error - (1 - t) * dt;
        const radius = pitchAt(at, duration, ball);
        relative.subVectors(ball, actual.hands);
        const met = T.MathUtils.clamp(relative.dot(along), barrel.from, barrel.to);
        relative.addScaledVector(along, -met);
        if (relative.lengthSq() > (radius + barrel.radius) ** 2) continue;
        back = false;
        // Estimate when the barrel would cross the plate, accounting for
        // the angle of the bat at contact and the speed of the pitch.
        const errorAtPlate =
          at + along.z / Math.hypot(along.x, along.z) / ((speed * Math.PI) / 180);
        // How far the barrel met the ball beneath its middle, or above it if negative.
        const under = relative.y / (radius + barrel.radius);
        return { error: errorAtPlate, speed, y: ball.y, z: ball.z, under };
      }
    },
  };
}
