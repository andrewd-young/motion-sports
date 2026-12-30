import type { ShotState } from 'shared/golf/messages';

type Point = readonly [x: number, z: number];
const heading = ([x, z]: Point, [tx, tz]: Point) => (Math.atan2(tx - x, z - tz) * 180) / Math.PI;

// The place this shot finishes with another turn or distance.
export function finish({ ball, target, turn: now }: ShotState, turn: number, distance: number) {
  const angle = ((heading(ball, target) + turn - now) * Math.PI) / 180;
  return [ball[0] + distance * Math.sin(angle), ball[1] - distance * Math.cos(angle)] as const;
}
