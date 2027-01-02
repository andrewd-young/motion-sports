import type { Person } from './party.ts';
import type { SportId } from './sports.ts';

// What both pages tell each other about who is playing and how it is going, whatever the
// sport. The server passes it along inside `action` and `state` messages without looking in.
// Each sport adds messages of its own.

// Lobby: nobody has picked a sport yet.
// Pick: the sport still has something to choose, such as a hole.
// Scores: between parts of a game, such as holes.
export type Stage = 'lobby' | 'pick' | 'play' | 'scores' | 'final';

export interface Standing {
  number: number;
  // From 1. Those who are tied share a place.
  place: number;
  tied: boolean;
  // As the sport says it, or a dash before there is one.
  score: string;
  // Something more about it, short and then in full: '37' and '37 strokes · +1'.
  detail?: string;
  summary?: string;
  // How they stand just now, such as 'In the hole'.
  note?: string;
  // Whether they have no more turns in this part of the game.
  finished?: boolean;
}

// Every phone is sent this, whole. Players go by their numbers.
export interface GroupState {
  sport: SportId;
  people: readonly Person[];
  // Who decides for everyone.
  leader?: number;
  stage: Stage;
  // Whether this is only practice, which goes on for as long as they like.
  practice: boolean;
  // Whether the camera is still showing the place off.
  touring: boolean;
  // How far the game has got, such as 'Hole 2 of 9', and a heading for the scores now.
  at: string;
  heading: string;
  // When someone who has just joined plays, such as 'Next hole'.
  late: string;
  // Those playing, best first.
  standings: readonly Standing[];
  // The best anyone has done at one thing so far, such as the longest home run.
  record?: { label: string; number: number; value: string };
  // Whose turn it is, and who is likely to be next.
  turn?: number;
  next?: number;
  // To say at the end in place of who won.
  headline?: string;
}

export type GroupAction =
  // The page has just connected, or is missing something. Send it everything.
  | { do: 'hello' }
  // Which way the player swings. Said on joining, and when it changes.
  | { do: 'hand'; left: boolean }
  // The phone shows this now. Sent by itself, so it does not mean that someone is playing.
  | { do: 'showing'; screen: string }
  // The rest are for whoever leads.
  // Also leads on from practice to a game.
  | { do: 'sport'; sport: SportId; practice?: boolean }
  // Pass over whoever's turn it is.
  | { do: 'skip' }
  // Play this part again from its start.
  | { do: 'restart' }
  // Go on from the scores, or play again after the last of them.
  | { do: 'next' }
  // Stop here and show how everyone did.
  | { do: 'end' }
  // Go back to picking a sport.
  | { do: 'lobby' };

// The `state` of a state message, along with what the sport adds. Any part can come alone.
export interface State {
  group?: GroupState;
  // The game is about to leave for another page, and will be back. What it is opening.
  loading?: { sport: SportId; title: string; detail: string };
}

export function ordinal(place: number) {
  const ends: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
  return `${place}${ends[new Intl.PluralRules('en', { type: 'ordinal' }).select(place)]}`;
}
export const placeName = ({ place, tied }: Pick<Standing, 'place' | 'tied'>) =>
  `${place}${tied ? '=' : ''}`;
