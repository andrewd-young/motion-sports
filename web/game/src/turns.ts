// Whose turn it is among everyone playing, whatever the sport. No rendering, and nothing
// about what a turn is.

import type { Stage } from 'shared/group';

export interface Entry {
  // Which player this is, as in party.ts.
  id: string;
  // Set once they have no more turns in this part of the game.
  done?: unknown;
  // Passed over until someone else has played.
  passed?: boolean;
  // Passed over until their phone is back.
  away?: boolean;
}

// Everything to carry to the next page. Each sport adds to it.
export interface Match<E extends Entry = Entry> {
  stage: Stage;
  // Whether this is only practice. Set when the sport is picked.
  practice?: boolean;
  entries: E[];
  turn?: string;
  // Who played last. Their turn is over, though it may still be on show.
  hitter?: string;
}

export interface Rules<E extends Entry> {
  // Who goes next out of these, who all can.
  pick: (left: readonly E[]) => E | undefined;
  // Whether they have anything to show for the game so far.
  counts: (entry: E) => boolean;
  // They are the last one left, and are not going to play on.
  giveUp: (entry: E) => void;
}

export function turns<E extends Entry>(match: Match<E>, { pick, counts, giveUp }: Rules<E>) {
  const find = (id: string | undefined) => match.entries.find((entry) => entry.id === id),
    group = () => match.entries.length > 1,
    next = (other?: string) =>
      pick(
        match.entries.filter(
          ({ id, done, away, passed }) => !done && !away && !passed && id !== other,
        ),
      );
  return {
    entry: find,
    group,
    turn: () => find(match.turn),
    // A turn that was cut short, as when the page was left during it.
    unplayed: () => (match.turn === match.hitter ? undefined : find(match.turn)),
    // This player has had their turn.
    took(id: string) {
      match.hitter = id;
      for (const other of match.entries) if (other.id !== id) other.passed = undefined;
    },
    // Whose turn it is now, or nobody's once everyone has finished or gone.
    advance() {
      let entry = next();
      if (!entry) {
        for (const entry of match.entries) entry.passed = undefined;
        entry = next();
      }
      match.turn = entry?.id;
      return entry;
    },
    // Who is likely to be after this.
    next: () => next(match.turn),
    // Everyone has finished, or is not here to. Someone has to have.
    over: () =>
      match.entries.some(({ done }) => done) &&
      match.entries.every(({ done, away }) => done ?? away),
    // Pass over whoever's turn it is: until they are back, if they are not here, or else once.
    skip(here: boolean) {
      const entry = find(match.turn);
      if (!entry || !group()) return;
      if (!here) entry.away = true;
      else if (next(entry.id)) entry.passed = true;
      else giveUp(entry);
    },
    // Their phone is here again.
    back(id: string) {
      const entry = find(id);
      if (entry) entry.away = undefined;
    },
    // They have left for good. Anyone with something to show for it stays listed.
    leave(id: string) {
      const entry = find(id);
      if (!entry) return;
      entry.away = true;
      if (!counts(entry)) match.entries.splice(match.entries.indexOf(entry), 1);
    },
    // Whether there is anything to show for the game so far.
    counts: () => match.entries.some(counts),
  };
}

// Best first, where `before` is negative if the first of two did better. Equals share a place.
export function ranked<Row>(rows: readonly Row[], before: (a: Row, b: Row) => number) {
  return [...rows].sort(before).map((row) => ({
    ...row,
    place: 1 + rows.filter((other) => before(other, row) < 0).length,
    tied: rows.some((other) => other !== row && !before(other, row)),
  }));
}
