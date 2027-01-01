import type { Person } from '../party.ts';

// What golf's phone page and game page tell each other. The server passes it along
// inside `action` and `state` messages without looking in.

// How far back swings go, as shares of a full backswing, to mark on the dial and map.
export const sizes = [0.25, 0.5, 0.75, 1] as const;
export type Size = (typeof sizes)[number];
export const sizeNames: Record<Size, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: 'Full' };
// Degrees the club goes back in a full backswing. Recorded full swings averaged 238 and
// half swings 128.
export const fullBackswing = 240;

// Choose: picking a club and a direction, so the club does nothing.
// Practice: a swing is measured, but the ball stays.
// Swing: the next swing plays the ball.
export type Mode = 'choose' | 'practice' | 'swing';

export interface Choice {
  // An index into `clubs`.
  club?: number;
  // Metres to the place being played for.
  goal?: number;
  // Degrees from the line the game suggests, positive right.
  turn?: number;
  // Somewhere to finish. The game turns that way and picks the club.
  to?: readonly [x: number, z: number];
}

// What the phone shows. Some of these only the phone knows about, such as a result that is
// still being read.
export type Screen =
  | 'turn'
  | 'choose'
  | 'aim-map'
  | 'grip'
  | 'practised'
  | 'result'
  | 'finished'
  | 'blocked'
  // Not playing just now.
  | 'lobby'
  | 'pick'
  | 'watch'
  | 'final';

export type Action =
  // The page has just connected, or is missing something. Send it everything.
  | { do: 'hello' }
  // Which way the player swings. Said on joining, and when it changes.
  | { do: 'hand'; left: boolean }
  // The phone shows this now. Sent by itself, so it does not mean that someone is playing.
  | { do: 'showing'; screen: Screen }
  // Leave out whatever stays the same.
  | ({ do: 'aim' } & Choice)
  | { do: 'mode'; mode: Mode }
  // Color the green by height while putting, or stop.
  | { do: 'slopes'; on: boolean }
  // Take the last shot back and play it again.
  | { do: 'redo' }
  // The rest are for whoever leads, or anyone playing alone.
  // Go on from the lobby to choosing a hole.
  | { do: 'start' }
  // Look at a hole, by its place on the course from 1, or choose how many to play.
  | { do: 'pick'; hole?: number; nine?: boolean }
  // Play the hole chosen, or stop looking around it and go to the tee.
  | { do: 'play' }
  // Pass over whoever's turn it is.
  | { do: 'skip' }
  // Play the hole again from the tee.
  | { do: 'restart' }
  // Go on to the next hole once this one is finished, or to a new round after the last.
  | { do: 'next' }
  // Stop the round here and show how everyone did.
  | { do: 'end' }
  // After that, go back to the lobby to let others in.
  | { do: 'lobby' };

// How the club was swung.
export interface Swing {
  // The backswing in degrees and speed in degrees a second. The speed expected is what a
  // putt needs. For any other swing it is scaled so that speed / expected is the share of
  // the right distance the ball goes, whether the speed or the backswing was off.
  backswing: number;
  speed: number;
  expected: number;
}

export interface Practice extends Swing {
  // Metres the ball would have gone, and how many it was meant to.
  distance: number;
  meant: number;
}

// A swing that played the ball.
export interface Stroke extends Swing {
  // Degrees of sideways curve. Positive slices.
  curve: number;
  putt: boolean;
  // Whether it was left-handed, which swaps a slice and a hook.
  left?: boolean;
}

export interface Last extends Stroke {
  // Metres it went, and is now from the pin.
  distance: number;
  toPin: number;
  // Where it ended: 'Fairway', 'In the water', 'Holed' and so on.
  ended: string;
  // Set if that cost a stroke on top of its own: where the ball was lost, and whether the
  // next is dropped nearby, dropped in the hole's drop zone or played again from the same place.
  penalty?: { at: readonly [x: number, z: number]; next: 'drop' | 'zone' | 'again' };
}

// The score over every hole of the course played so far.
export interface RoundTotal {
  holes: number;
  strokes: number;
  par: number;
  // Whether that was the last hole.
  done: boolean;
}

// Everything about the shot in hand. Sent whole whenever any of it changes, so a lost
// message does no lasting harm.
export interface ShotState {
  hole: string;
  par: number;
  // Strokes taken so far.
  strokes: number;
  phase: 'ready' | 'moving' | 'stopped' | 'holed';
  mode: Mode;
  // Whether a swing would not count yet, until the player holds still over the ball.
  waiting: boolean;
  toPin: number;
  // The surface the ball is on, and the share of its usual distance a shot keeps there.
  lie: string;
  share: number;
  // The clubs that can be played from here, longest first.
  clubs: readonly string[];
  club: number;
  putting: boolean;
  goal: number;
  // Metres each of `sizes` should go with this club from this lie, at a usual speed
  // for its size. Empty when putting. Only a guide until the player has swung.
  distances: readonly number[];
  // Metres this shot is meant to go: to the goal, or as near as this club gets.
  meant: number;
  turn: number;
  // Metres a putt climbs from the ball to the hole, and the ground's rise per metre to
  // the right on the way.
  slope?: { climb: number; side: number };
  // Whether greens are colored by height for putts.
  slopes: boolean;
  // Where the ball lies, and where the shot is meant to finish.
  ball: readonly [x: number, z: number];
  target: readonly [x: number, z: number];
  // Metres a second, and the way it blows in radians, 0 along the shot and positive
  // turning right. A tailwind is 0.
  wind: { speed: number; toward: number };
  // The last practice with this club and goal from here.
  practice?: Practice;
  // The stroke that set the ball moving, until it stops.
  stroke?: Stroke;
  last?: Last;
  // Once the hole is finished, unless it was only practice.
  round?: RoundTotal;
}

// How one player is doing over the round.
export interface Standing {
  // Over the holes they have finished: strokes, strokes over par, and how many holes.
  strokes: number;
  over: number;
  holes: number;
  // From 1. Those who are tied share a place.
  place: number;
  tied: boolean;
  // Strokes on this hole so far, and how they finished it.
  now: number;
  done?: 'holed' | 'picked up';
}

// Who is playing and how it is going. Every phone is sent this, whole. Players go by their
// numbers.
export interface GroupState {
  people: readonly Person[];
  // Who decides for everyone.
  leader?: number;
  stage: 'lobby' | 'pick' | 'play' | 'scores' | 'final';
  // Whether to play the whole course or one hole.
  nine: boolean;
  // The hole on show. The practice hole is number 0.
  hole: { number: number; name: string; par: number };
  // Whether the camera is still showing it off.
  touring: boolean;
  // Whether this is the last hole.
  last: boolean;
  // Those playing this hole, best first.
  standings: readonly (Standing & { number: number })[];
  // Whose turn it is, and who is likely to be next.
  turn?: number;
  next?: number;
  // Who can still take their last shot back.
  redo?: number;
}

// The hole seen from above, in metres, with x to the right and z down the page.
export interface HoleMap {
  box: { left: number; right: number; far: number; near: number };
  tee: readonly [x: number, z: number];
  pin: readonly [x: number, z: number];
  // Where a ball lost in some of the water is dropped, if that is a set place.
  drop?: readonly [x: number, z: number];
  // Closed outlines as x, z, x, z and so on, in the order to paint them.
  areas: {
    kind:
      | 'fairway'
      | 'green'
      | 'sand'
      | 'cliff'
      | 'limestone'
      | 'sandstone'
      | 'lava'
      | 'snow'
      | 'water';
    outline: readonly number[];
  }[];
  // Outlines of the same form around everything in bounds.
  course: (readonly number[])[];
  // Trees as x, z, radius and so on.
  trees: readonly number[];
}

// The `state` of a state message. Any part can come alone.
export interface State {
  map?: HoleMap;
  // Only for the player whose turn it is.
  shot?: ShotState;
  group?: GroupState;
  // The game is about to leave for another hole, and will be back. What it is, if known.
  loading?: { number: number; name?: string; par?: number };
}
