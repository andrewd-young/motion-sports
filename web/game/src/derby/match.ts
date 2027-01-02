// A home run derby for everyone: whose turn it is and the scores. Everyone bats once, then
// everyone bats again, all at the same pitches. Practice has no end.

import { ranked, turns, type Entry as Turn, type Match as Turns } from '../turns.ts';
import { pitches, score, type Result } from './rules.ts';

interface Entry extends Turn {
  // How each of their pitches went. Those before they joined are empty.
  results: (Result | null)[];
}
export type Match = Turns<Entry>;

export function derbyMatch(saved: Match = { stage: 'lobby', entries: [] }) {
  const match = saved;
  const everyone = turns(match, {
    // Whoever has had the fewest pitches, in the order they joined. Someone who was away
    // catches up.
    pick: (left) =>
      left.reduce<Entry | undefined>(
        (first, entry) => (first && first.results.length <= entry.results.length ? first : entry),
        undefined,
      ),
    counts: ({ results }) => results.some(Boolean),
    giveUp(entry) {
      if (!match.practice) entry.done = true;
    },
  });
  const start = (id: string, missed = 0): Entry => ({
    id,
    results: Array.from({ length: missed }, () => null),
  });
  return {
    ...everyone,
    match,
    last: () => true,
    begin(people: readonly string[]) {
      Object.assign(match, { stage: 'play', entries: people.map((id) => start(id)) });
      match.turn = match.hitter = undefined;
    },
    // Anyone new bats from the pitch the others have got to.
    arrive(people: readonly string[]) {
      const counts = match.entries
        .filter(({ done, away }) => !done && !away)
        .map(({ results }) => results.length);
      // The last pitch is over, so they wait for the next game.
      if (!counts.length && match.entries.some(({ done }) => done)) return;
      const at = counts.length ? Math.min(...counts) : 0;
      for (const id of people) if (!everyone.entry(id)) match.entries.push(start(id, at));
    },
    played(id: string, result: Result) {
      const entry = everyone.entry(id);
      if (!entry) return;
      entry.results.push(result);
      everyone.took(id);
      if (!match.practice && entry.results.length >= pitches.length) entry.done = true;
    },
    restart() {
      match.entries = match.entries.map(({ id, away }) => ({
        ...start(id),
        ...(away && { away }),
      }));
      match.turn = match.hitter = undefined;
    },
    // Most points first, and the longest home run breaks a tie. Practice ranks nobody.
    standings: () =>
      ranked(
        match.entries.map(({ id, results, done }) => {
          const seen = results.filter((result) => result !== null);
          return { id, ...score(seen), pitches: seen.length, done: !!done };
        }),
        (a, b) => (match.practice ? 0 : b.points - a.points || b.longest - a.longest),
      ),
  };
}
export type DerbyMatch = ReturnType<typeof derbyMatch>;
