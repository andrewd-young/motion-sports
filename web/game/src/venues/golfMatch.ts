// A round of golf for everyone: which hole it is at, whose turn it is and the scores.
// No rendering, and nothing about where balls go, which is for golfRound.ts.

import type { Standing } from 'shared/golf/messages';
import type { Progress } from './golfRound.ts';

export type Stage = 'lobby' | 'pick' | 'play' | 'scores' | 'final';

interface Entry {
  // Which player this is, as in party.ts.
  id: string;
  // Strokes on each hole finished, by its name. A hole they missed is not there.
  scores: Record<string, number>;
  // How they stand on this hole.
  strokes: number;
  ball?: Progress['ball'];
  toPin: number;
  done?: 'holed' | 'picked up';
  // Passed over until someone else has played.
  passed?: boolean;
  // Passed over until their phone is back.
  away?: boolean;
}

// Everything to carry to the next page.
export interface Match {
  stage: Stage;
  // Whether to play the whole course, or one hole.
  nine: boolean;
  // The names of the holes, in the order they are played, and which of them is next.
  order: string[];
  at: number;
  pars: Record<string, number>;
  // In the order they tee off.
  entries: Entry[];
  turn?: string;
  // Who played last, and may take it back.
  hitter?: string;
}

const fresh = { strokes: 0, toPin: Infinity } as const;

export function golfMatch(
  saved: Match = { stage: 'lobby', nine: true, order: [], at: 0, pars: {}, entries: [] },
) {
  const match = saved;
  const hole = () => match.order[match.at],
    find = (id: string | undefined) => match.entries.find((entry) => entry.id === id),
    started = () => match.entries.some(({ strokes, done, away }) => !away && (strokes || done)),
    group = () => match.entries.length > 1,
    last = () => match.at >= match.order.length - 1;
  // Nobody is held up by one bad hole.
  const most = () => 2 * (match.pars[hole()] ?? Infinity);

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

  // Those on the tee go first, in order. Then it is whoever is farthest from the pin.
  function pick(other?: string) {
    const left = match.entries.filter(
      ({ id, done, away, passed }) => !done && !away && !passed && id !== other,
    );
    return (
      left.find(({ strokes }) => !strokes) ??
      left.reduce<Entry | undefined>(
        (far, entry) => (far && far.toPin >= entry.toPin ? far : entry),
        undefined,
      )
    );
  }

  function finish(entry: Entry, done: NonNullable<Entry['done']>) {
    entry.done = done;
    entry.strokes = done === 'holed' ? entry.strokes : most();
    entry.scores[hole()] = entry.strokes;
  }

  return {
    match,
    hole,
    group,
    last,
    turn: () => find(match.turn),
    entry: find,
    // Play these holes from the first, with these people.
    begin(order: readonly string[], people: readonly string[]) {
      Object.assign(match, { stage: 'play', order, at: 0, pars: {}, entries: people.map(tee) });
      match.turn = match.hitter = undefined;
    },
    // On this hole, now that it is known. Anyone new plays from here, unless it is under way.
    // Returns whether anyone was added.
    arrive(par: number, people: readonly string[]) {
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
      match.hitter = id;
      for (const other of match.entries) if (other !== entry) other.passed = undefined;
      if (holed) finish(entry, 'holed');
      else if (group() && strokes >= most()) finish(entry, 'picked up');
    },
    // Whose turn it is now, or nobody's once everyone has finished or gone.
    advance() {
      let next = pick();
      if (!next) {
        for (const entry of match.entries) entry.passed = undefined;
        next = pick();
      }
      match.turn = next?.id;
      return next;
    },
    // Who is likely to be after this.
    next: () => pick(match.turn),
    // Everyone has finished, or is not here to. Someone has to have.
    over: () =>
      match.entries.some(({ done }) => done) &&
      match.entries.every(({ done, away }) => done ?? away),
    // Put a player back to how they stood before their last shot. It is their turn again.
    undo(id: string, { strokes, ball }: Progress, toPin: number) {
      const entry = find(id);
      if (!entry) return;
      delete entry.scores[hole()];
      Object.assign(entry, { strokes, ball, toPin, done: undefined });
      match.turn = id;
      match.hitter = undefined;
    },
    // Pass over whoever's turn it is: until they are back, if they are not here, or else once.
    // With nobody else left to play, they pick up.
    skip(here: boolean) {
      const entry = find(match.turn);
      if (!entry || !group()) return;
      if (!here) entry.away = true;
      else if (pick(entry.id)) entry.passed = true;
      else finish(entry, 'picked up');
    },
    // Their phone is here again.
    back(id: string) {
      const entry = find(id);
      if (entry) entry.away = undefined;
    },
    // They have left for good. Returns whether they are still on the card.
    leave(id: string) {
      const entry = find(id);
      if (!entry) return false;
      entry.away = true;
      if (Object.keys(entry.scores).length || entry.strokes) return true;
      match.entries.splice(match.entries.indexOf(entry), 1);
      return false;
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
    standings(): (Standing & { id: string })[] {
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
      return rows.sort(before).map((row) => ({
        ...row,
        place: 1 + rows.filter((other) => before(other, row) < 0).length,
        tied: rows.some((other) => other !== row && !before(other, row)),
      }));
    },
  };
}
export type GolfMatch = ReturnType<typeof golfMatch>;
