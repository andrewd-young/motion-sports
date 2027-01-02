import type * as T from 'three';
import { crowd, type Look, type Seat } from '../graphics/crowd.ts';
import { random } from '../graphics/random.ts';
import type { Shot } from './golfFlight.ts';
import { dangers, room, seats, standing } from './golfStands.ts';
import type { Hole } from './holes';
import type { Point } from './shapes.ts';

// The derby's fans in golf clothes. They keep quiet until there is something to cheer.
const look: Look = {
  shirts: [0xf4efe2, 0xf4efe2, 0xe59a8c, 0x9cc3b0, 0x2e4a6b, 0xe8c66a, 0x86a9cc],
  hats: [0xfff5df, 0xfff5df, 0xd9c29a, 0x22344a, 0x4d6b52],
  gears: [0xffffff, 0xffb813, 0xe63724],
  holding: { flag: 0, finger: 0, towel: 0.4 },
  seated: false,
  restless: false,
  shadows: true,
};

export function golfGallery(scene: T.Scene, hole: Hole) {
  const { venue } = hole,
    places: Seat[] = seats(hole, random(`${hole.name} gallery`));
  if (!places.length) return;
  const fans = crowd(scene, places, { ...look, around: hole.pin }),
    stand = standing(venue);
  return {
    // Let the player in to the ball, with room to swing and see ahead. Others stroll back.
    wait(x: number, z: number, heading: number, others: readonly Point[]) {
      fans.clear(room(x, z, heading, others), stand, venue.height, true);
    },
    // Get out of the way of a shot, and of the camera that stops at `camera` to watch it.
    hit(shot: Shot, camera: Point) {
      fans.clear(dangers(shot, camera, fans.spots(), venue.height), stand, venue.height);
    },
    cheer: fans.cheer,
    celebrate: fans.celebrate,
    sigh: fans.sigh,
    hush: fans.hush,
    update(seconds: number, ball: T.Vector3) {
      fans.watch(ball.x, ball.z);
      fans.update(seconds);
    },
  };
}
