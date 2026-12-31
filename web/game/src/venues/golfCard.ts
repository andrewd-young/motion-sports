import type { GolfHole } from './golfHole';
import { frameHole, holePicture } from './golfPicture';
import type { Point } from './shapes';

// The size a card's map is laid out at, and how much finer its picture is.
export const mapWidth = 288,
  mapHeight = 320;
const finer = 2;

// What there is to know about a hole before playing it.
export interface HoleCard {
  name: string;
  par: number;
  // Metres along the usual way to the pin, and how far the pin is above the tee.
  length: number;
  climb: number;
  // The address of the picture of the hole, and where the tee and the pin are on it.
  // Players find their own way between them.
  picture: string;
  tee: Point;
  pin: Point;
}

export async function holeCard(hole: GolfHole): Promise<HoleCard> {
  const { name, par, tee, pin, routes, venue } = hole,
    [width, height] = [finer * mapWidth, finer * mapHeight],
    frame = frameHole(hole, width, height);
  const usual = [tee, ...(routes?.[0].via ?? []), pin];
  const place = ([x, z]: Point): Point => [
    ((x - frame.x) * frame.scale) / finer,
    ((z - frame.z) * frame.scale) / finer,
  ];
  return {
    name,
    par,
    length: usual
      .slice(1)
      .reduce((sum, [x, z], i) => sum + Math.hypot(x - usual[i][0], z - usual[i][1]), 0),
    climb: venue.height(...pin) - venue.height(...tee),
    picture: await holePicture(hole, frame, width, height),
    tee: place(tee),
    pin: place(pin),
  };
}
