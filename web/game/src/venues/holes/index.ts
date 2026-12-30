import type { Venue } from '../../graphics/venue';
import paint from '../golf.glsl?raw';
import { cup } from '../golfFlight';
import type { GolfHole } from '../golfHole';

// Every hole, by its name in the address: ?hole=horseshoe-bay. Only the one being
// played is downloaded.
const holes: Record<string, () => Promise<{ default: GolfHole }>> = {
  valley: () => import('./valley'),
  'horseshoe-bay': () => import('./horseshoeBay'),
};

export type Hole = Omit<GolfHole, 'venue'> & { venue: Venue };

export async function loadHole(id: string | null): Promise<Hole> {
  const { default: hole } = await (holes[id ?? ''] ?? holes.valley)();
  const { venue, pin, beach } = hole;
  // The hole as x, z and radius, and how high a beach reaches.
  return {
    ...hole,
    venue: {
      ...venue,
      paint: `const vec3 HOLE=vec3(${[...pin, cup].join()});\nconst float BEACH=${beach.toFixed(2)};\n${paint}`,
    },
  };
}
