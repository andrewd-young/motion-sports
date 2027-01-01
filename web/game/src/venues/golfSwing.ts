import * as T from 'three';

export const clubLength = 0.95;
// Angle between the shaft and the ground when the sole sits flat.
export const lie = (62 * Math.PI) / 180;

// Directions for a right-handed player ready to swing, target toward -z.
const shaft = new T.Vector3(Math.cos(lie), -Math.sin(lie), 0),
  target = new T.Vector3(0, 0, -1),
  // The swing turns about this line, which leans back over the player.
  axis = shaft.clone().cross(target);
// The club's turn in that stance. See golfClub.ts for its own axes.
export const address = new T.Quaternion().setFromRotationMatrix(
  new T.Matrix4().makeBasis(axis, shaft, target),
);
// From between the shoulders to the hands.
const arms = new T.Vector3(0.16, -0.6, 0);

const degrees = Math.PI / 180;
// A left-handed swing is a right-handed one in a mirror held square to the target line. This
// turns either into the other.
export const mirror = (turn: T.Quaternion) => turn.set(turn.x, -turn.y, -turn.z, turn.w);
// The same for how it met the ball.
export const mirrorStrike = (strike: Strike): Strike => ({
  ...strike,
  aim: -strike.aim,
  curve: -strike.curve,
});
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

// How far the arms have turned when the club has turned this far. They start back
// together, then the wrists hinge. With the arms level the shaft stands about 90°
// to them, and at the top about 60°. Gryc et al. (2019) measured 73° ± 16° there
// for skilled players with a 7 iron.
function armTurn(club: number) {
  return 0.5 * club + 8 * degrees * Math.tanh(club / (25 * degrees));
}
// The arms stay long until they pass level, then the elbows fold. They fold less
// after the ball, where both arms are thrown out toward the target. Measured from
// webcam video of recorded swings.
function armReach(turn: number) {
  return turn < 0
    ? 1 - 0.4 * T.MathUtils.smoothstep(-turn, 85 * degrees, 145 * degrees)
    : 1 - 0.22 * T.MathUtils.smoothstep(turn, 60 * degrees, 135 * degrees);
}

// The least backswing in degrees, and speed in degrees a second, that count as a
// shot. A tap-in is far gentler than any other shot, but settling over the ball in
// recorded swings stayed under 40°/s.
const swinging = { backswing: 25, speed: 100 },
  putting = { backswing: 10, speed: 40 };

// The club passing through the ball. Angles are in degrees.
export interface Strike {
  // How far back the club went, and how fast it was turning at the ball.
  backswing: number;
  speed: number;
  // Which way the club was moving through the ball: positive right, negative left.
  aim: number;
  // Sideways curve: positive slices, negative hooks, 0 flies straight.
  curve: number;
}

// Wrist roll curves the shot. Only a roll too small to feel flies straight, and the
// largest stay playable. Grips differ too much between players, and even between
// one player's sessions, to expect a roll either way.
export function curve(face: number) {
  const bend = Math.min(30, Math.abs(face) - 4);
  return bend > 0 ? Math.sign(face) * bend : 0;
}

// The turn of the club alone leaves out the shoulders, so a swing straight at the
// target reads this many degrees to the right. The average of 30 recorded swings.
const outward = 6;

const up = new T.Vector3(0, 1, 0),
  out = new T.Vector3(0, 0, 1),
  none = new T.Quaternion();

// Turns phone readings into a golf club. A phone knows how it is turned but not
// where it is, so the hands follow from how far through the swing the club is.
//
// Everything is measured from the player's own stance, taken whenever they hold
// still. No two people grip or face the same way, and nobody has to press a
// button, which would change the grip.
export function golfSwing() {
  const club = address.clone(),
    hands = new T.Vector3();
  // The club's true turn is stance * phone * grip. Shots are judged by this. The
  // drawn club and hands follow a predicted phone instead, and ease over whenever
  // the stance changes.
  const actual = address.clone(),
    stance = new T.Quaternion(),
    grip = new T.Quaternion(),
    reached = new T.Vector3(),
    // How far the drawn club and hands still are from the new stance.
    clubEase = new T.Quaternion(),
    handsEase = new T.Vector3();
  // Turn from the ball, negative going back and positive toward the target. It
  // is followed from reading to reading because a full swing passes 180°.
  let turn = 0,
    // Where the drawn club has turned to.
    drawn = 0,
    furthest = 0,
    still = 0,
    moved = false,
    started = false,
    waiting = false,
    least = swinging;
  const pointing = new T.Vector3(),
    // Where the club pointed at the last reading.
    pointed = new T.Vector3(),
    level = new T.Vector3(),
    along = new T.Vector3(),
    turned = new T.Quaternion();

  // Take this pose as standing over the ball with a square face.
  function ready(phone: T.Quaternion) {
    pointing.copy(up).applyQuaternion(phone);
    const reach = Math.hypot(pointing.x, pointing.z);
    // Phones are often held flatter than a club, and swung flatter too. Tip the
    // whole swing down by up to 30° and count the rest as an angled grip.
    const steeper = T.MathUtils.clamp(-lie - Math.atan2(pointing.y, reach), -0.52, 0.52);
    // Straight down has no heading, so keep the last stance.
    if (reach > 0.1)
      stance
        .setFromAxisAngle(up, Math.atan2(pointing.z, pointing.x))
        .premultiply(turned.setFromAxisAngle(out, steeper));
    grip.copy(stance).multiply(phone).invert().multiply(address);
    turn = furthest = still = 0;
    moved = started;
    started = true;
    waiting = false;
  }

  // How far the club has turned in this pose, near the last reading's turn.
  function progress(club: T.Quaternion) {
    pointing.copy(up).applyQuaternion(club);
    // Square to the swing, the club shows no progress either way.
    if (Math.abs(pointing.dot(axis)) >= 0.97) return turn;
    return turn + wrap(Math.atan2(pointing.dot(target), pointing.dot(shaft)) - turn);
  }

  // Seconds to hold still for a new stance. A pause away from the ball may be the top
  // of a swing, so wait longer there.
  const settling = () => (Math.abs(turn) < least.backswing * degrees ? 0.4 : 1.5);

  // Which way the face points: positive is open and negative is closed.
  function face() {
    level.copy(out).applyQuaternion(actual);
    return Math.atan2(level.x, -level.z) / degrees;
  }

  return {
    club,
    // Where the hands are, from where they start.
    hands,
    ready,
    // Ignore the club until the player next holds still, so lowering it after one
    // shot cannot play the next.
    wait() {
      waiting = true;
    },
    waiting: () => waiting,
    // How much of the time to hold still has passed while waiting, from 0 to 1.
    settled: () => (waiting ? Math.min(1, still / settling()) : 1),
    // Degrees the drawn club is back from the ball, or 0 at or past it.
    back: () => Math.max(0, -drawn / degrees),
    // Count gentler strokes while the player holds a putter.
    putt(on: boolean) {
      least = on ? putting : swinging;
    },
    // Take one reading: the phone's pose, how fast it is turning in degrees a
    // second, and the seconds since the last. Returns the strike when the club
    // comes back through the ball.
    read(phone: T.Quaternion, speed: number, seconds: number): Strike | undefined {
      const before = turn,
        faceBefore = face();
      pointed.copy(up).applyQuaternion(actual);
      still = speed < 15 ? still + seconds : 0;
      if (!started || still > settling()) ready(phone);
      actual.copy(stance).multiply(phone).multiply(grip);
      turn = progress(actual);

      furthest = Math.min(furthest, turn);
      if (before >= 0 || turn < 0) return undefined;
      const backswing = -furthest / degrees;
      furthest = 0;
      // Shorter or slower than any real shot is just settling over the ball.
      if (waiting || backswing < least.backswing || speed < least.speed) return undefined;
      // A fast club turns 12° between readings, so work out the face in between.
      const facing = T.MathUtils.lerp(faceBefore, face(), before / (before - turn));
      // The club came down before the ball and rises after it, and its tilted circle
      // changes heading on the way. Turn back to where it met the ball.
      along
        .copy(pointing)
        .sub(pointed)
        .applyAxisAngle(axis, -(before + turn) / 2);
      const path = Math.atan2(along.x, -along.z) / degrees;
      // Settling with the phone straight down gives no heading, so keep the worst
      // miss playable.
      const aim = T.MathUtils.clamp(path - outward, -20, 20);
      return { backswing, speed, aim, curve: curve(facing) };
    },
    // Place the club and hands for a frame, this many seconds after the last, from
    // where the phone is likely to be. This never affects a shot.
    draw(phone: T.Quaternion, seconds: number) {
      turned.copy(stance).multiply(phone).multiply(grip);
      drawn = progress(turned);
      const across = T.MathUtils.clamp(pointing.dot(axis), -1, 1),
        arm = armTurn(drawn);
      reached.copy(arms).multiplyScalar(armReach(arm)).applyAxisAngle(axis, arm);
      // Off the swing's plane, the arms go part of the way with the club.
      along.copy(shaft).applyAxisAngle(axis, drawn).cross(axis);
      reached.applyAxisAngle(along, 0.5 * Math.asin(across)).sub(arms);
      if (moved) {
        clubEase.copy(turned).invert().multiply(club);
        handsEase.copy(hands).sub(reached);
        moved = false;
      }
      // Ease the difference away, not the club, which would trail behind a swing.
      const left = Math.exp(-seconds / 0.1);
      clubEase.slerp(none, 1 - left);
      handsEase.multiplyScalar(left);
      club.copy(turned).multiply(clubEase);
      hands.copy(reached).add(handsEase);
    },
    face,
  };
}
