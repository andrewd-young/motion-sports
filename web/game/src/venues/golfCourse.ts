import type { RoundTotal } from 'shared/golf/messages';
import { keep, kept } from '../keep.ts';

const name = 'scores';

// Keeps score over the course, which is every hole but the first, the one for practice.
// A round starts again at its first hole.
export function golfCourse([, ...course]: readonly string[], playing: string) {
  const at = course.indexOf(playing);
  const scores = at ? ((kept(name) ?? {}) as Record<string, { strokes: number; par: number }>) : {};
  let done = false;
  return {
    next: course[(at + 1) % course.length],
    // Playing a hole again replaces its score.
    finish(strokes: number, par: number) {
      if (at < 0) return;
      scores[playing] = { strokes, par };
      done = at === course.length - 1;
      // Whichever hole comes after the last, it is in a new round.
      keep(name, done ? {} : scores);
    },
    total(): RoundTotal | undefined {
      const played = Object.values(scores);
      if (at < 0 || !played.length) return;
      return {
        holes: played.length,
        strokes: played.reduce((sum, { strokes }) => sum + strokes, 0),
        par: played.reduce((sum, { par }) => sum + par, 0),
        done,
      };
    },
  };
}
export type Course = ReturnType<typeof golfCourse>;
