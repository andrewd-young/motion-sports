import * as T from 'three';
import type { Key } from '../testSwing.ts';

// Angles are the turn of the barrel, 0 square to the plate and positive toward the
// pitcher, then how far it points above level.
const yaw = new T.Quaternion(),
  rise = new T.Quaternion(),
  up = new T.Vector3(0, 1, 0),
  out = new T.Vector3(0, 0, 1);
export function batPose([turn, above]: readonly number[], to: T.Quaternion) {
  yaw.setFromAxisAngle(up, T.MathUtils.degToRad(turn));
  rise.setFromAxisAngle(out, T.MathUtils.degToRad(above - 90));
  return to.copy(yaw).multiply(rise);
}

// Level across the plate, to line the bat up.
export const level: Key[] = [[0, 0, 0]];
// Up over the back shoulder to wait for the pitch.
export const load: Key[] = [
  [0, 0, 0],
  [0.7, -125, 50],
];

// From the load through the plate and around. Seconds are from the press. Modelled on
// published swings, which take about 0.15 s from the start down to contact.
function swing(name: string, slower: number, above: number) {
  const keys: [number, number, number][] = [
    [0, -125, 50],
    [0.05, -104, 15],
    [0.1, -60, above],
    [0.15, 0, above],
    [0.19, 55, above + 5],
    [0.24, 115, 12],
    [0.33, 185, 28],
    [0.47, 230, 38],
  ];
  return {
    name,
    // Seconds from the press until the barrel is over the plate.
    reach: 0.15 * slower,
    keys: keys.map(([at, turn, above]): Key => [at * slower, turn, above]),
  };
}
export const swings = [
  swing('Full', 1, -20),
  swing('Easy', 2.5, -20),
  swing('Under the ball', 1, -50),
  swing('Over the ball', 1, 32),
];
