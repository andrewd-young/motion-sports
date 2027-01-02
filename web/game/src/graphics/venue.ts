import type { Lamp } from './lamps';
import type { Tree } from './trees';
import type { Plant } from './plants';

// Water running through these points, from its source down. Y is the surface, and width
// is the metres from bank to bank at each point. The bed is part of the venue's height.
export interface Stream {
  course: readonly (readonly [x: number, y: number, z: number, width: number])[];
}

// Metres that still water with an edge reaches past it, over ground that is low enough.
export const brim = 1;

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
  // Density of tall or close-cropped tufts, from 0 (bare) to 1 (full).
  grass: (x: number, z: number, cropped?: boolean) => number;
  // Bare rock: metres to its edge, negative on it, and which scan it wears.
  rock?: {
    edge: (x: number, z: number) => number;
    scan: 'cliff' | 'limestone' | 'sandstone' | 'lava';
    // Metres beyond the usable ground, where decorative outcrops can stand.
    outside?: (x: number, z: number) => number;
    // Metres that broken rock may stand out from a tall face here, up to 6. Without it faces are
    // as smooth as the land. `height` leaves it out, so play within reach needs `top`. See crags.ts.
    juts?: (x: number, z: number) => number;
  };
  // Height with that broken rock on it. Set when the scenery is built, if there is any.
  top?: (x: number, z: number) => number;
  // What covers the ground in the woods. Moss unless given.
  woodland?: 'moss' | 'needles';
  // Whether the paint lays red dirt anywhere.
  dirt?: boolean;
  // Snow lies on ground above this height, where it is not too steep to hold it.
  snow?: number;
  // Still water at this level, wherever the ground is lower. Its bed is part of height.
  // Within gives metres to the edge of the basin it fills, negative inside, for places
  // with lower ground elsewhere. Without it the water runs on to the horizon.
  water?: {
    level: number;
    look: 'sea' | 'lake' | 'river';
    within?: (x: number, z: number) => number;
    // Where its shores are in view, if that is not the venue's own area. Past this it is
    // drawn as open and deep, whatever stands in it.
    shores?: Venue['area'];
  };
  // Running water at any height. Its steep parts are waterfalls.
  streams?: Stream[];
  // Height of the surface of any water here, or -Infinity where there is none.
  waterline?: (x: number, z: number) => number;
  // Where distant stands of pines may grow beyond the detailed trees.
  treeLine?: (x: number, z: number) => boolean;
  // Electric lights, on at dusk.
  lamps?: Lamp[];
  trees: Tree[];
  plants: Plant[];
  // GLSL that chooses a turf for each surface. See ground.glsl.
  paint: string;
  // Values that GLSL can read and the venue's owner can change during play.
  paintUniforms?: Record<string, { value: number }>;
}

// Height of the ground, or of the water over it.
export const surface = (
  { height, waterline }: Pick<Venue, 'height' | 'waterline'>,
  x: number,
  z: number,
) => Math.max(height(x, z), waterline?.(x, z) ?? -Infinity);
