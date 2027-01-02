import type { GroupState, Standing } from 'shared/group';
import type { Motion } from 'shared/motion';
import type * as T from 'three';
import type { Weather } from './graphics/environment';
import type { Venue } from './graphics/venue';
import type { Party, Player } from './party';
import type { Entry, Match, turns } from './turns';

// What a sport is given. Everything to do with who is playing is in session.ts.
export interface SportContext {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  // Where shadows are sharpest.
  focus: T.Vector3;
  party: Party;
  // The sport's `match.match` from the page before, if any.
  saved: unknown;
  // Send the sport's own part of the state to one phone, or to all.
  send: (state: object, slot?: number) => void;
  // Something everyone is told has changed, or is to be carried to the next page.
  changed: () => void;
  // A turn is over, so go on to the next.
  advance: () => void;
  // Play from the start, with everyone here.
  begin: () => void;
  // Go to where the match has got to.
  go: () => void;
  // Leave for another page of the same sport.
  leave: (query: Record<string, string>, loading: { title: string; detail: string }) => void;
  splash: (x: number, z: number, size: number) => void;
  // The player has just lined up. Only for recording swings.
  lined: () => void;
  // What a swing measured. Only for working on the game.
  note: (text: string) => void;
  // Dissolve to another time of day, in minutes past midnight. Ask for `changes` in the weather.
  // Anything the sport lights itself can change right after, out of sight. Returns how to
  // hurry it along, for when the camera cuts.
  relight: (time: number) => () => void;
}

// A table of everyone's scores, part by part.
export interface Table {
  title: string;
  // The first is over the names.
  columns: readonly string[];
  // Which column has just been played, if the rest are still to come.
  now?: number;
  // Something to compare with, such as par, one for each column.
  under?: readonly string[];
  // One cell for each column but the first. Those marked did well.
  rows: readonly { id: string; cells: readonly (string | { good: string })[] }[];
}

// The turns of a match, and what else every match can do.
export interface SportMatch extends Omit<ReturnType<typeof turns>, 'entry' | 'turn'> {
  match: Match;
  entry: (id: string | undefined) => Entry | undefined;
  turn: () => Entry | undefined;
  begin: (people: readonly string[]) => void;
  // Take in anyone new, if it is not too late.
  arrive: (people: readonly string[]) => void;
  restart: () => void;
  // Whether this is the last part of the game.
  last: () => boolean;
}

// A sport. All of this is there before its scenery is, so that people can come and go.
export interface Sport {
  match: SportMatch;
  describe: () => Pick<GroupState, 'at' | 'heading' | 'late' | 'headline'> & {
    standings: readonly (Omit<Standing, 'number'> & { id: string })[];
    record?: { label: string; id: string; value: string };
  };
  // For a game in parts, shown after each.
  table?: () => Table;
  // Someone has picked this sport, to play or, if the match says so, to practice.
  open: () => void;
  // Go on after the scores, for a game in parts.
  onward?: () => void;
  // Go to the page the match is at. Returns whether that is another than this.
  travel?: () => boolean;
  // Something chosen on a phone that only this sport knows about. It comes from the network,
  // so expect anything. `leads` is whether that player may decide for everyone.
  act: (action: unknown, from: Player, leads: boolean) => void;
  // Build the place. It holds the page up.
  load: () => Promise<Scene>;
}

export interface Scene {
  venue: Venue;
  weather: Weather;
  hands: T.Vector3;
  // Where the camera will cut to soon, to draw what is there ahead of time.
  next: () => T.Vector3[];
  // Take up someone's turn, or nobody's while there is nobody to play.
  take: (entry?: Entry) => void;
  // Whether a turn can start, is under way, or is over and still on show.
  phase: () => 'ready' | 'moving' | 'over';
  // A new game starts, or this part of it starts over.
  clear: () => void;
  // Look around the place, or stop looking and play.
  tour: () => void;
  play: () => void;
  touring: () => boolean;
  // Someone may have changed their name or come back.
  refresh: () => void;
  // Send everything to one phone, or to all.
  hello: (slot?: number) => void;
  // What every phone is told along with the group.
  more?: () => object;
  // Whether a swing is on, which nothing may cover, and whether there is time to read scores.
  showing: () => { swing: boolean; between: boolean };
  // The player has changed hands.
  hand: (left: boolean) => void;
  // The phone may be held in any way now, and this is how.
  align: (pose: T.Quaternion) => void;
  // A reading from the phone of whoever's turn it is, which will have happened this many
  // seconds ago once seen.
  motion: (pose: T.Quaternion, motion: Motion, late: number) => void;
  // Call once per frame, with the phone's likely pose in it. Time is when the frame is for, in
  // milliseconds on the page's clock. Place what moves by it or by delta, in seconds. The clock
  // itself runs on unevenly before each frame gets here.
  frame: (delta: number, likely: T.Quaternion | undefined, time: number) => void;
  // Left out of the game players get. See dev.ts.
  tools?: () => Promise<Tools>;
}

// What a sport adds for working on it.
export interface Tools {
  // Each key and what it does.
  keys: readonly (readonly [key: string, does: string])[];
  // Returns whether the key was one of them.
  press: (key: string, repeat: boolean) => boolean;
  // Swing for whoever's turn it is, through this, which stands in for their phone.
  swing: (feed: (frame: ArrayBuffer | undefined) => void) => void;
  motion: (motion: Motion) => void;
  lined: () => void;
}
