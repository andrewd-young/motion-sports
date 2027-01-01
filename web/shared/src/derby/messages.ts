import type { GroupAction, State as SharedState } from '../group.ts';

// What baseball's phone page and game page tell each other, besides what every sport does.

// How a pitch went, for the batter to read.
export interface Call {
  // 'Home run!' or 'Foul', and how far it went or what to do about it.
  title: string;
  detail: string;
  points: number;
  // Whether it went over the part of the wall that is worth more.
  bonus: boolean;
  // When the bat got there, from 0 for early to 1 for late, and between which of those it
  // had to, for the bonus. Left out if there was no swing.
  timing?: { at: number; from: number; to: number; word: string };
  // Whether the barrel met the middle of the ball.
  height?: string;
}

// Everything about the turn in hand. Sent whole whenever any of it changes, and only to the
// player whose turn it is.
export interface BatState {
  // Ready: until the batter says so. Align: until they hold still over the plate. Then it is
  // the pitch, the ball in the air, and how it went.
  phase: 'ready' | 'align' | 'pitch' | 'flight' | 'result';
  // From 1, and what kind: 'Fastball'.
  pitch: number;
  kind: string;
  // Where it is worth more, such as 'Bonus over center'.
  goal: string;
  // Whether the ball is on its way.
  released: boolean;
  // How their last pitch went.
  call?: Call;
}

// The batter is ready for the pitch.
export type Action = GroupAction | { do: 'pitch' };

// What baseball adds to the `state` of a state message.
export interface State extends SharedState {
  bat?: BatState;
}
