import type { Quaternion } from 'shared/motion';

// Notices a gripped phone being lifted to be read. Over the ball the top edge points down
// like a club, and in recorded swings the phone was also on its side. To
// read it, they raise that edge with the screen up and level from side to side, and hold
// it there.

// How far each of these leans from level, as the sine of the angle.
const lowered = -0.3, // the top edge, about 17° down
  raised = 0.2, // the top edge, about 12° up
  faceUp = 0.25,
  sideways = 0.35,
  onSide = 0.6;
// Milliseconds to hold it, how far it may waver meanwhile, and the longest gap between
// readings that still counts as holding.
const hold = 1000,
  waver = Math.cos((10 * Math.PI) / 360),
  gap = 300;

export function liftDetector() {
  let armed = false,
    held: Quaternion | undefined,
    start = 0,
    last = 0;
  return {
    // Call when the phone may be lifted next. It has to be gripped first, since the
    // player was just reading it.
    reset() {
      armed = false;
      held = undefined;
    },
    // Feed every pose, phone to earth with Z up. True once for each lift.
    read(pose: Quaternion, time: number) {
      const [x, y, z, w] = pose;
      const top = 2 * (y * z + w * x),
        right = 2 * (x * z - w * y),
        screen = 1 - 2 * (x * x + y * y);
      const late = time - last > gap;
      last = time;
      if (top < lowered || Math.abs(right) > onSide) armed = true;
      if (!armed || top < raised || screen < faceUp || Math.abs(right) > sideways) {
        held = undefined;
        return false;
      }
      const still =
        held && Math.abs(held[0] * x + held[1] * y + held[2] * z + held[3] * w) > waver && !late;
      if (!still) {
        held = pose;
        start = time;
        return false;
      }
      if (time - start < hold) return false;
      armed = false;
      held = undefined;
      return true;
    },
  };
}
