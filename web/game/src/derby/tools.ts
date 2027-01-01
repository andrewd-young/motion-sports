import { recorder } from '../recorder';
import type { Tools } from '../sport';
import { testSwing } from '../testSwing';
import type { Phase } from './hud';
import { batPose, level, load, swings } from './testSwings';

// What baseball adds to the development tools. See dev.ts.
export function derbyTools(phase: () => Phase, ready: () => void): Tools {
  // Real swings to tune the bat's path and the hit against.
  const recordings = recorder(
    [
      ['Full swing', 10],
      ['Easy swing', 5],
      ['High pitch', 3],
      ['Low pitch', 3],
      ['Waggle and load, no swing', 3],
    ],
    'Hold the bat still where you would meet the ball. At the beep, load and swing.',
  );
  let feed: (frame: ArrayBuffer | undefined) => void = () => undefined,
    chosen = 0,
    // One swing a pitch, and whether it is over.
    swung = false,
    ended = false;
  const test = testSwing((frame) => {
    feed(frame);
  }, batPose);
  const keys: [string, string][] = [
    ['', 'T pitches, then T again swings'],
    ['Shift T', ''],
    ['R', 'record swings'],
  ];
  const label = () => {
    const { name, reach } = swings[chosen];
    keys[1][1] = `next kind of swing (${name}, ${Math.round(1000 * reach)} ms to the plate)`;
  };
  label();
  return {
    keys,
    press(key, repeat) {
      if (repeat) return false;
      if (key === 'r') recordings.toggle();
      else if (key === 'T') {
        chosen = (chosen + 1) % swings.length;
        label();
      } else return false;
      return true;
    },
    swing(to) {
      if (phase() === 'ready') {
        test.stop();
        feed = to;
        swung = ended = false;
        test.play(level);
        ready();
      } else if (phase() === 'pitch' && test.playing() && !swung) {
        swung = true;
        test.play(swings[chosen].keys, () => {
          ended = true;
        });
      }
    },
    motion(motion) {
      recordings.motion(motion);
      // Going quiet before a pitch has gone by would bring it back.
      if (ended && phase() !== 'pitch') test.stop();
    },
    lined() {
      recordings.calibrated();
      // Lined up, so bring the bat back.
      if (phase() === 'pitch' && test.playing()) test.play(load);
    },
  };
}
