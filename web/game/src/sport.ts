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
  joined: () => void;
  splash: (x: number, z: number, size: number) => void;
}
export interface Sport {
  venue: Venue;
  weather: Weather;
  hands: T.Vector3;
  connect(): void;
  disconnect(): void;
  align(): void;
  action(action: unknown): void;
  motion(motion: Motion, late: number): void;
  frame(delta: number, likely: T.Quaternion | undefined, connected: boolean): void;
}
