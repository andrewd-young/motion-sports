import { qualities } from './graphics/quality.ts';

export type Grade = keyof typeof qualities;
// Best first.
export const grades = Object.keys(qualities) as Grade[];

// Milliseconds of frames to judge at a time, and what a frame may take on average before there
// is too much to draw. Below `easy`, there may be time for more.
const span = 2000,
  slow = 22,
  easy = 18;
// One longer gap is a page that was hidden or held up, and says nothing about drawing. Several
// in a row are a computer that is far too slow.
const gap = 250;
// Slow spans in a row before drawing less, and easy ones before trying more.
const patience = 2,
  ease = 15;

// What it has found out about this computer, to go by on the next page too.
export const unknown = () => ({
  // Easy spans before trying more. Longer after each time that was too much.
  wait: ease,
  // Drawing less did not help, so something else is slow.
  useless: false,
});

// Chooses how much to draw from how long frames take. One slow moment changes nothing. It
// keeps `known` up to date.
export function pace(start: Grade, known = unknown()) {
  let at = grades.indexOf(start),
    times: number[] = [],
    total = 0,
    // The first span after a change is still settling.
    settling = true,
    held = false,
    slows = 0,
    easies = 0,
    // Whether the last change was to try more.
    trying = false,
    // Where drawing less began, and how long frames took there.
    from: { at: number; mean: number } | undefined;

  function move(to: number) {
    at = to;
    slows = easies = 0;
    settling = true;
  }
  function judge() {
    // Leave out the slowest few, which are mostly something else that the page had to do.
    times.sort((a, b) => a - b);
    const kept = times.slice(0, Math.ceil(0.9 * times.length)),
      mean = kept.reduce((sum, time) => sum + time, 0) / kept.length;
    if (mean > slow) {
      easies = 0;
      if (known.useless || ++slows < patience) return;
      if (trying) known.wait *= 4;
      trying = false;
      if (at < grades.length - 1) {
        from ??= { at, mean };
        move(at + 1);
      } else if (from && mean > 0.85 * from.mean) {
        // A browser saving power, or a busy computer. Look good at that speed instead.
        known.useless = true;
        move(from.at);
      }
      return;
    }
    slows = 0;
    from = undefined;
    if (mean > easy) {
      easies = 0;
      return;
    }
    if (++easies < known.wait || !at) return;
    trying = true;
    move(at - 1);
  }
  return {
    grade: () => grades[at],
    // Count a frame that took this many milliseconds.
    frame(time: number) {
      const first = time > gap && !held;
      held = time > gap;
      if (first) return;
      times.push(time);
      total += time;
      if (total < span) return;
      if (!settling) judge();
      else settling = false;
      times = [];
      total = 0;
    },
  };
}
