import type { Venue } from '../../graphics/venue';
import paint from '../golf.glsl?raw';
import { cup } from '../golfFlight';
import type { GolfHole } from '../golfHole';

// Every hole, by its name in the address: ?hole=horseshoe-bay. Only the one being
// played is downloaded for play. The first is for practice, and the rest are the course
// in order.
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

export type Hole = Omit<GolfHole, 'venue'> & { venue: Venue };

export async function loadHole(id: string): Promise<Hole> {
  const { default: hole } = await holes[id]();
  const { venue, pin, raked, desert } = hole;
  const circle = (at: readonly number[]) => `vec3(${at.map((n) => n.toFixed(4)).join()})`;
  // Circles are x, z and radius. GLSL has no empty lists, so without bunkers there is one of no size.
  return {
    ...hole,
    venue: {
      ...venue,
      paint: `const vec3 HOLE=${circle([...pin, cup])};
const vec2 TEE=vec2(${hole.tee.map((n) => n.toFixed(4)).join()});
const vec3 RAKED[]=vec3[](${(raked.length ? raked : [[0, 0, 0]]).map(circle).join()});
const bool DESERT=${desert};
${paint}`,
    },
  };
}
