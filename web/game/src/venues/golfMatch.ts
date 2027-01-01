// A round of golf for everyone: which hole it is at, whose turn it is and the scores.
// No rendering, and nothing about where balls go, which is for golfRound.ts.

import { ranked, turns, type Entry as Turn, type Match as Turns } from '../turns.ts';
import type { Progress } from './golfRound.ts';

interface Entry extends Turn {
  // Strokes on each hole finished, by its name. A hole they missed is not there.
  scores: Record<string, number>;
  // How they stand on this hole.
  strokes: number;
  ball?: Progress['ball'];
  toPin: number;
  done?: 'holed' | 'picked up';
}

export interface Match extends Turns<Entry> {
  // Whether to play the whole course, or one hole.
  nine: boolean;
  // The names of the holes, in the order they are played, and which of them is next.
  order: string[];
  at: number;
  pars: Record<string, number>;
}

const fresh = { strokes: 0, toPin: Infinity } as const;

export function golfMatch(
  saved: Match = { stage: 'lobby', nine: true, order: [], at: 0, pars: {}, entries: [] },
) {
  const match = saved;
  // Nobody is held up by one bad hole.
  const most = () => 2 * (match.pars[hole()] ?? Infinity);
  const everyone = turns(match, {
    // Those on the tee go first, in order. Then it is whoever is farthest from the pin.
    pick: (left) =>
      left.find(({ strokes }) => !strokes) ??
      left.reduce<Entry | undefined>(
        (far, entry) => (far && far.toPin >= entry.toPin ? far : entry),
        undefined,
      ),
    counts: ({ scores, strokes }) => !!strokes || Object.keys(scores).length > 0,
    giveUp(entry) {
      finish(entry, 'picked up');
    },
  });
  const { entry: find, group } = everyone,
    hole = () => match.order[match.at],
    started = () => match.entries.some(({ strokes, done, away }) => !away && (strokes || done));

  const tee = (id: string): Entry => ({ id, scores: {}, ...fresh });
  function clear() {
    match.entries = match.entries.map(({ id, scores, away }) => ({
      id,
      scores,
      ...fresh,
      ...(away && { away }),
    }));
    match.turn = match.hitter = undefined;
  }

  function finish(entry: Entry, done: NonNullable<Entry['done']>) {
    entry.done = done;
    entry.strokes = done === 'holed' ? entry.strokes : most();
    entry.scores[hole()] = entry.strokes;
  }

  return {
    ...everyone,
    match,
    hole,
    // Whether this is the last hole.
    last: () => match.at >= match.order.length - 1,
    // Play these holes from the first, with these people.
    begin(people: readonly string[], order: readonly string[] = match.order) {
      Object.assign(match, { stage: 'play', order, at: 0, pars: {}, entries: people.map(tee) });
      match.turn = match.hitter = undefined;
    },
    // Anyone new plays from here, unless the hole is under way. Returns whether anyone was added.
    arrive(people: readonly string[], par: number) {
      match.pars[hole()] = par;
      const missing = people.filter((id) => !find(id));
      if (!missing.length || started()) return false;
      match.entries.push(...missing.map(tee));
      return true;
    },
    // Say how a player stands once their ball has stopped.
    played(id: string, { strokes, ball, holed }: Progress, toPin: number) {
      const entry = find(id);
      if (!entry) return;
      Object.assign(entry, { strokes, ball, toPin });
      everyone.took(id);
      if (holed) finish(entry, 'holed');
      else if (group() && strokes >= most()) finish(entry, 'picked up');
    },
    // Put a player back to how they stood before their last shot. It is their turn again.
    undo(id: string, { strokes, ball }: Progress, toPin: number) {
      const entry = find(id);
      if (!entry) return;
      delete entry.scores[hole()];
      Object.assign(entry, { strokes, ball, toPin, done: undefined });
      match.turn = id;
      match.hitter = undefined;
    },
    // Everyone plays this hole again.
    restart() {
      for (const { scores } of match.entries) delete scores[hole()];
      clear();
    },
    // On to the next hole. The best score on this one tees off first.
    onward() {
      const score = ({ scores }: Entry) => scores[hole()] ?? Infinity;
      match.entries.sort((a, b) => score(a) - score(b) || 0);
      match.at++;
      match.stage = 'play';
      clear();
    },
    // Best first. Someone who has missed more than half the holes comes after those who have
    // not, whatever their score.
    standings() {
      const holes = Math.max(0, ...match.entries.map(({ scores }) => Object.keys(scores).length));
      const rows = match.entries.map(({ id, scores, strokes, done }) => {
        const played = Object.entries(scores),
          total = played.reduce((sum, [, score]) => sum + score, 0),
          par = played.reduce((sum, [name]) => sum + match.pars[name], 0);
        return { id, strokes: total, over: total - par, holes: played.length, now: strokes, done };
      });
      const few = (row: (typeof rows)[number]) => 2 * row.holes < holes,
        before = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
          +few(a) - +few(b) || a.over - b.over;
      return ranked(rows, before);
    },
  };
}
export type GolfMatch = ReturnType<typeof golfMatch>;
