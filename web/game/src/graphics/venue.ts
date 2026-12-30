import type { Tree } from './trees';
import type { Plant } from './plants';

// Everything the scenery needs to know about a place. Units are metres in
// three.js coordinates (Y up). A golf hole, a court or a park is one of
// these; nothing else in this folder knows which.
export interface Venue {
  // The part people see up close. Coarse ground carries on to the horizon.
  area: { left: number; right: number; far: number; near: number };
  height: (x: number, z: number) => number;
  // Up to four signed distances to the edges of surfaces, negative inside.
  // The ground shader reads these, so painted edges match the game's own rules.
  surfaces: (x: number, z: number) => readonly [number, number, number, number];
  // Where the ground has steps too small for the usual grid, such as a cut edge.
  fine?: (x: number, z: number) => boolean;
  // How thickly 3D tufts grow, from 0 (mown or bare) to 1 (rough).
  grass: (x: number, z: number) => number;
  // Still water at this level, wherever the ground is lower. Its bed is part of height.
  water?: { level: number; look: 'sea' };
  trees: Tree[];
  plants: Plant[];
  // GLSL that chooses a turf for each surface. See ground.glsl.
  paint: string;
}
