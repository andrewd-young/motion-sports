import type { GroupState } from 'shared/group';
import type { Quaternion } from 'shared/motion';

// What a sport's screens can ask about the group, whatever the sport.
export function room() {
  let group: GroupState | undefined,
    // Which of the room's phones this is.
    slot = -1,
    // Whether this player has yet to answer that it is their turn.
    called = false,
    // Whether the turn is theirs only because they took it back.
    returning = false;
  const me = () => group?.people.find((each) => each.connected && each.slot === slot),
    alone = () => !!group && group.standings.length < 2,
    mine = () => !!group && group.stage === 'play' && group.turn === me()?.number;
  return {
    group: () => group,
    me,
    person: (number?: number) => group?.people.find((each) => each.number === number),
    standing: () => group?.standings.find(({ number }) => number === me()?.number),
    leads: () => !!group && group.leader === me()?.number,
    // Whether nobody else is playing.
    alone,
    // Whether it is this player's turn, and whether they are still to say that they know.
    mine,
    called: () => called,
    answer: () => {
      called = false;
    },
    // The next turn will be one they asked for.
    expect: () => {
      returning = true;
    },
    as(now: number) {
      slot = now;
    },
    // Returns whether this is the start of their turn.
    set(next: GroupState) {
      const before = mine();
      group = next;
      if (before || !mine()) return false;
      called = !alone() && !returning;
      returning = false;
      return true;
    },
    forget() {
      group = undefined;
      called = returning = false;
    },
  };
}
export type Room = ReturnType<typeof room>;

// A sport's own screens. The game keeps the state of play, and these show it and ask for
// changes.
export interface Screens {
  // Take in what the game sent.
  state: (state: unknown) => void;
  // It is this player's turn now.
  turn: () => void;
  // The screen to show, or none to leave it to the group's. While it is this player's turn,
  // none means that the game has yet to say enough.
  screen: () => string | undefined;
  // Bring that screen up to date once it is on the page, or know that another is.
  paint: (screen: string | undefined) => void;
  // What the turn is, such as 'Pitch 4 · Fastball'.
  call: () => string;
  // They have answered that they are ready.
  ready: () => void;
  // Where the phone points, while the game has a use for it.
  pose?: (orientation: Quaternion, time: number) => void;
  // Drop what a game said before it left.
  forget: () => void;
}
