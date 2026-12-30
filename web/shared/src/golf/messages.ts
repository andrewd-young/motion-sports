// What golf's phone page and game page tell each other. The server passes it along
// inside `action` and `state` messages without looking in.

// How far back to swing, as a share of a full backswing.
export const sizes = [0.25, 0.5, 0.75, 1] as const;
export type Size = (typeof sizes)[number];
export const sizeNames: Record<Size, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: 'Full' };
// Degrees the club goes back in a full backswing. Going further adds no distance.
export const fullBackswing = 200;

// Choose: picking a club and a direction, so the club does nothing.
// Practice: a swing is measured, but the ball stays.
// Swing: the next swing plays the ball.
export type Mode = 'choose' | 'practice' | 'swing';

export interface Choice {
  // An index into `clubs`.
  club?: number;
  size?: Size;
  // Degrees from the line the game suggests, positive right.
  turn?: number;
  // Somewhere to finish. The game turns that way and picks the club and size.
  to?: readonly [x: number, z: number];
}

export type Action =
  // The page has just connected, or is missing something. Send it everything.
  | { do: 'hello' }
  // Leave out whatever stays the same.
  | ({ do: 'aim' } & Choice)
  | { do: 'mode'; mode: Mode }
  // Take the last shot back and play it again.
  | { do: 'redo' }
  // Play the hole again from the tee.
  | { do: 'restart' };

export interface Practice {
  // Metres the ball would have gone, and how many it was meant to.
  distance: number;
  meant: number;
  // The backswing in degrees and speed in degrees a second, with those it needed.
  backswing: number;
  speed: number;
  needed: { backswing: number; speed: number };
}

export interface Last {
  // Metres it went, and is now from the pin.
  distance: number;
  toPin: number;
  // Where it ended: 'Fairway', 'In the water', 'Holed' and so on.
  ended: string;
  backswing: number;
  // Degrees of sideways curve. Positive slices.
  curve: number;
  putt: boolean;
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
  toPin: number;
  // The surface the ball is on, and the share of its usual distance a shot keeps there.
  lie: string;
  share: number;
  // The clubs that can be played from here, longest first.
  clubs: readonly string[];
  club: number;
  putting: boolean;
  size: Size;
  // Metres each of `sizes` should go with this club from this lie, at a usual speed
  // for its size. Empty when putting. Only a guide until the player has swung.
  distances: readonly number[];
  // Metres this shot is meant to go: one of those distances, or a putt's length.
  meant: number;
  turn: number;
  // Metres a putt climbs from the ball to the hole, and the ground's rise per metre to
  // the right on the way.
  slope?: { climb: number; side: number };
  // Where the ball lies, and where the shot is meant to finish.
  ball: readonly [x: number, z: number];
  target: readonly [x: number, z: number];
  // Metres a second, and the way it blows in radians, 0 along the shot and positive
  // turning right. A tailwind is 0.
  wind: { speed: number; toward: number };
  // The last practice with this club and size from here.
  practice?: Practice;
  last?: Last;
}

// The hole seen from above, in metres, with x to the right and z down the page.
export interface HoleMap {
  box: { left: number; right: number; far: number; near: number };
  tee: readonly [x: number, z: number];
  pin: readonly [x: number, z: number];
  // Closed outlines as x, z, x, z and so on, in the order to paint them.
  areas: { kind: 'fairway' | 'green' | 'sand' | 'water'; outline: readonly number[] }[];
  // Trees as x, z, radius and so on.
  trees: readonly number[];
}

// The `state` of a state message. Either part can come alone.
export interface State {
  map?: HoleMap;
  shot?: ShotState;
}
