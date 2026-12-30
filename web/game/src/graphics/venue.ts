import type { Tree } from './trees';
import type { Plant } from './plants';

// Everything the scenery needs to know about a place. Units are metres in
// three.js coordinates (Y up). A golf hole, a court or a park is one of
// these; nothing else in this folder knows which.
export interface Venue {
  // Half the side of the square of ground to build, and the spacing of its grid.
  ground: { half: number; step: number };
  height(x: number, z: number): number;
  // How thickly 3D tufts grow, from 0 (mown or bare) to 1 (rough).
  grass(x: number, z: number): number;
  trees: Tree[];
  plants: Plant[];
  // GLSL that paints the ground. See ground.glsl for the two functions to define.
  paint: string;
}
