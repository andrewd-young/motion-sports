import { random } from '../../graphics/random';
import type { Venue } from '../../graphics/venue';
import paint from '../golf.glsl?raw';
import { cup } from '../golfFlight';
import type { GolfHole } from '../golfHole';

// Every hole, by its name in the address: ?hole=horseshoe-bay. Only the one being
// played is downloaded for play. The first is for practice, which has a button of its own,
// and the rest are the course in order.
export const holes: Record<string, () => Promise<{ default: GolfHole }>> = {
  valley: () => import('./valley'),
  'horseshoe-bay': () => import('./horseshoeBay'),
  'lone-island': () => import('./loneIsland'),
  'timber-gate': () => import('./timberGate'),
  skyfall: () => import('./skyfall'),
  'stepping-stones': () => import('./steppingStones'),
  'the-crater': () => import('./theCrater'),
  'dune-sea': () => import('./duneSea'),
  'broken-canyon': () => import('./brokenCanyon'),
  'the-falls': () => import('./theFalls'),
};

// Numbered by its place on the course, from 1. The practice hole is 0.
export type Hole = Omit<GolfHole, 'venue'> & {
  venue: Venue;
  number: number;
  // How strongly the green is colored by height, from 0 to 1.
  slopeView: { value: number };
};

export async function loadHole(id: string): Promise<Hole> {
  const { default: hole } = await holes[id]();
  const { venue, pin, raked, desert } = hole;
  const circle = (at: readonly number[]) => `vec3(${at.map((n) => n.toFixed(4)).join()})`;
  const mowing = random(hole.name + ' mowing');
  const route = [hole.tee, ...(hole.routes?.[0].via ?? []), pin];
  const points = route.map((at) => 'vec2(' + at.map((n) => n.toFixed(4)).join() + ')');
  const slopeView = { value: 0 };
  // Circles are x, z and radius. GLSL has no empty lists, so without bunkers there is one of no size.
  return {
    ...hole,
    slopeView,
    number: Object.keys(holes).indexOf(id),
    venue: {
      ...venue,
      paintUniforms: { slopeView },
      paint: `const vec3 HOLE=${circle([...pin, cup])};
const float HOLE_LEVEL=${venue.height(...pin).toFixed(4)};
uniform float slopeView;
const vec2 ROUTE[]=vec2[](${points.join()});
const float PASS_RATE=${(0.84 + 0.34 * mowing()).toFixed(4)};
const float CONTRAST=${(0.115 + 0.07 * mowing()).toFixed(4)};
const bool NEEDLES=${venue.woodland === 'needles'};
const vec3 RAKED[]=vec3[](${(raked.length ? raked : [[0, 0, 0]]).map(circle).join()});
const bool DESERT=${desert};
${paint}`,
    },
  };
}
