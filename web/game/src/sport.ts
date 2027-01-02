import type * as T from 'three';
import type { Motion } from 'shared/motion';
import type { Venue } from './graphics/venue';
import type { Weather } from './graphics/environment';
export interface SportContext {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  focus: T.Vector3;
  pose: T.Quaternion;
  send: (state: unknown) => void;
  // Take a made-up reading in place of the phone's. See testSwing.ts.
  test: (frame: ArrayBuffer | undefined) => void;
  // Show or hide the code that opens the phone page.
  showCode: (on: boolean) => void;
  // Whether a phone is here, or was as the last page closed.
  phoneHere: boolean;
  // Wait for this before building a venue, which holds the page up.
  painted: Promise<void>;
  splash: (x: number, z: number, size: number) => void;
  // Dissolve to another time of day, in minutes past midnight. Ask for `changes` in the weather.
  // Anything the sport lights itself can change right after, out of sight. Returns how to
  // hurry it along, for when the camera cuts.
  relight: (time: number) => () => void;
}
export interface Sport {
  venue: Venue;
  weather: Weather;
  hands: T.Vector3;
  // Where the camera will cut to soon, to draw what is there ahead of time.
  next(): T.Vector3[];
  connect(): void;
  disconnect(): void;
  align(): void;
  action(action: unknown): void;
  motion(motion: Motion, late: number): void;
  // Time is when the frame is for, in milliseconds on the page's clock. Place what moves by it
  // or by delta, in seconds. The clock itself runs on unevenly before each frame gets here.
  frame(delta: number, likely: T.Quaternion | undefined, connected: boolean, time: number): void;
}
