import * as T from 'three';
import type { Key } from '../testSwing.ts';
import { address, lie } from './golfSwing.ts';

// Angles are the turn of the club, 0 at the ball and positive toward the target, then the
// heading of the swing and the roll of the wrists.
const axis = new T.Vector3(1, 0, 0).applyQuaternion(address),
  up = new T.Vector3(0, 1, 0),
  part = new T.Quaternion();
export function clubPose([turn, heading, roll]: readonly number[], to: T.Quaternion) {
  to.setFromAxisAngle(up, T.MathUtils.degToRad(heading));
  to.multiply(part.setFromAxisAngle(axis, T.MathUtils.degToRad(turn))).multiply(address);
  return to.multiply(part.setFromAxisAngle(up, T.MathUtils.degToRad(roll)));
}

// Hold still over the ball, go back this many degrees, and come down to reach this speed at
// the ball in degrees a second. Then finish, and return to the ball. The wrists roll from
// square, toward a slice if positive.
export function strokeKeys(back: number, speed: number, rolled = 0): Key[] {
  const hold = 0.5,
    top = hold + (back > 100 ? 0.8 : 0.6),
    down = (2 * back) / speed,
    ball = top + down,
    through = Math.min(back, 190),
    finish = ball + (2.4 * through) / speed;
  // A turn of the body alone reads a few degrees to the right. See golfSwing.ts.
  const heading = -6,
    roll = rolled - 5,
    // That also swings the shaft back around the player, which reads as this much less turn.
    met = -heading * Math.cos(lie);
  return [
    [0, 0, 0, 0],
    [hold, 0, 0, 0],
    [top, met - back, heading, roll],
    ...[0.25, 0.5, 0.75, 1].map((u): Key => [
      top + u * down,
      met + back * (u * u - 1),
      heading,
      roll,
    ]),
    [ball + 0.08, met + 0.07 * speed, heading, roll],
    [finish, met + through, heading, roll],
    [finish + 0.5, met + through, heading, roll],
    [finish + 1.3, 0, 0, 0],
  ];
}
export const strokes = [
  { name: 'Straight', keys: strokeKeys(200, 700) },
  { name: 'Hook', keys: strokeKeys(200, 700, -27) },
  { name: 'Slice', keys: strokeKeys(200, 700, 27) },
  { name: 'Half', keys: strokeKeys(130, 530) },
];
