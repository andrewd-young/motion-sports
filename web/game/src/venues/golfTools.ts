import { recorder } from '../recorder';
import type { Tools } from '../sport';
import { testSwing } from '../testSwing';
import { putter } from './golfFlight';
import type { golfGame } from './golfGame';
import type { golfMenu } from './golfMenu';
import { clubPose, strokeKeys, strokes } from './golfTestSwings';
import type { Hole } from './holes';

const steps: Record<string, ['club' | 'turn', 1 | -1]> = {
  w: ['club', -1],
  s: ['club', 1],
  a: ['turn', -1],
  d: ['turn', 1],
};

// What golf adds to the development tools. See dev.ts.
export function golfTools(
  hole: Hole,
  game: ReturnType<typeof golfGame>,
  menu: ReturnType<typeof golfMenu>,
  look: {
    play: () => void;
    // Leave the look around for the tee, or keep looking.
    goToTee: () => void;
    linger: () => void;
  },
): Tools {
  const { play } = game;
  // Real swings to tune swing detection and the club's path against.
  const swings = recorder([
    ['Full swing', 5],
    ['Half swing', 5],
    ['Putt', 5],
    ['Small wiggles over the ball, no swing', 3],
  ]);
  let feed: (frame: ArrayBuffer | undefined) => void = () => undefined,
    chosen = 0;
  const test = testSwing((frame) => {
    feed(frame);
  }, clubPose);
  const keys: [string, string][] = [
    ['Shift T', ''],
    ['P', 'practice'],
    ['W S', 'club'],
    ['A D', 'aim'],
    ['← →', 'hole, or way to the pin'],
    ['[ ]', 'open the hole before or after'],
    ['1–5', 'views'],
    ['6', 'back to the ball'],
    ['0', 'show off the hole'],
    ['R', 'record swings'],
  ];
  const label = () => {
    keys[0][1] = `next kind of swing (${strokes[chosen].name})`;
  };
  label();
  return {
    keys,
    press(key, repeat) {
      // Hold a key to keep going.
      if (key in steps) {
        look.goToTee();
        game.step(...steps[key]);
        return true;
      }
      if (repeat) return false;
      const view = hole.views[Number(key) - 1];
      if (view) play.look(...view);
      else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const by = key === 'ArrowLeft' ? -1 : 1;
        if (play.touring()) menu.step(by);
        else game.route(by);
      } else if (key === '[' || key === ']') menu.step(key === '[' ? -1 : 1);
      else if (key === '6') play.goToBall();
      else if (key === '0') look.linger();
      else if (key === 'p') game.setMode('practice');
      else if (key === 'r') swings.toggle();
      else if (key === 'T') {
        chosen = (chosen + 1) % strokes.length;
        label();
      } else return false;
      return true;
    },
    swing(to) {
      look.play();
      if (test.playing() || !play.ready()) return;
      feed = to;
      game.swing();
      const { club, full } = game.round().stance();
      // A putt goes back in proportion to its speed, as recorded ones did.
      test.play(
        club === putter ? strokeKeys(Math.max(8, 0.24 * full), full) : strokes[chosen].keys,
        test.stop,
      );
    },
    motion(motion) {
      swings.motion(motion);
    },
    lined() {
      swings.calibrated();
    },
  };
}
