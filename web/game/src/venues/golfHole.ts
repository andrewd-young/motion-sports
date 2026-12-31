import type { Plant } from '../graphics/plants';
import { noise, random } from '../graphics/random.ts';
import type { Habit, Tree } from '../graphics/trees';
import type { Venue } from '../graphics/venue';
import { box, ellipse, join, mix, path, smooth, wobble } from './shapes.ts';
import type { Ellipse, Point, Shape } from './shapes';

// Rounded lobes run together. Sand sweeps up a face on the side toward the
// target and lies almost level with the turf where players walk in.
export interface Bunker {
  lobes: Ellipse[];
  target: Point;
  depth: number;
}
// A way to play the hole: points to aim for before the pin.
export interface Route {
  name: string;
  via: readonly Point[];
}
// What makes one hole different from the next. The rest is worked out below.
export interface Plan {
  name: string;
  par: number;
  // Seeds the trees and plants.
  seed: string;
  area: Venue['area'];
  // The first is played from. Each is raised above the land, which it meets again
  // this many metres from its edge.
  tees: { at: Point; half: Point; raise: number; ease: number }[];
  pin: Point;
  // Only needed when there is a choice, or somewhere to aim before the pin.
  routes?: Route[];
  // Height of the land alone, before tees, green, bunkers and shore are shaped into it.
  land: Shape;
  fairway: Shape;
  green: Shape;
  // Height of the green itself.
  greenTop: Shape;
  bunkers: Bunker[];
  // The edge of play. Woods grow outside it.
  bounds: Shape;
  // Every tree in play. The woods fill themselves in.
  trees: readonly Point[];
  habits: Habit[];
  water?: { level: number; edge: Shape; look: 'sea' };
  // Views to try on the number keys: a point to stand at, eye height and a point to face.
  views: [from: Point, eye: number, to: Point][];
}
export type GolfHole = ReturnType<typeof golfHole>;

// Metres of beach above the waterline, metres from there to where the land has its own
// height again, and the rise of the beach per metre.
const beach = 7,
  bank = 30,
  shoreSlope = 0.11,
  deepest = 6;

// Turn a plan into a place to play.
export function golfHole(plan: Plan) {
  const { area, tees, pin, green, bounds, bunkers, water } = plan;
  const { left, right, far, near } = area;
  // Where the ball is teed up, ahead of the middle.
  const tee: Point = [tees[0].at[0], tees[0].at[1] - 2];

  const bunkerEdge = (x: number, z: number, { lobes }: Bunker) =>
    lobes.map((lobe) => ellipse(x, z, lobe)).reduce((a, b) => join(a, b, 3.6)) +
    0.5 * wobble(x, z, 0.35);
  const bunkerSand: Shape = (x, z) => Math.min(...bunkers.map((b) => bunkerEdge(x, z, b)));
  // Metres to the waterline. A plan only gives a rough distance, which would leave the
  // beach wide in some places and narrow in others, so correct it by how fast it changes.
  // That jumps along a headland, between one shore and the other, so it fades up the bank.
  const shoreline: Shape = (x, z) => {
    if (!water) return Infinity;
    const d = water.edge(x, z);
    if (d > bank) return d;
    const rate = Math.hypot(water.edge(x + 1, z) - d, water.edge(x, z + 1) - d);
    return d / mix(Math.max(0.7, rate), 1, smooth(beach, bank, d));
  };
  // The beach and the bed below it are sand too.
  const sand: Shape = water
    ? (x, z) => Math.min(bunkerSand(x, z), shoreline(x, z) - beach - 3 * wobble(x, z, 0.05))
    : bunkerSand;
  const fairway: Shape = (x, z) =>
    Math.min(...tees.map(({ at, half }) => box(x, z, at, half)), plan.fairway(x, z));

  // Land runs down to an even beach, and on below the water.
  const land: Shape = water
    ? (x, z) => {
        const d = shoreline(x, z);
        if (d > bank) return plan.land(x, z);
        const shore = water.level + Math.max(-deepest, shoreSlope * d);
        return mix(shore, plan.land(x, z), smooth(beach, bank, d));
      }
    : plan.land;
  const teeLevels = tees.map(({ at, raise }) => land(...at) + raise);

  // The ground with its tees and green, before any sand is dug out.
  function turf(x: number, z: number) {
    let y = land(x, z);
    tees.forEach(({ at, half, ease }, i) => {
      y = mix(teeLevels[i], y, smooth(0.6, ease, box(x, z, at, half)));
    });
    const g = green(x, z);
    return g < 16 ? mix(plan.greenTop(x, z), y, smooth(1.5, 16, g)) : y;
  }

  const digs = bunkers.map((bunker) => {
    const { lobes, target, depth } = bunker;
    const x = lobes.reduce((sum, { at }) => sum + at[0], 0) / lobes.length,
      z = lobes.reduce((sum, { at }) => sum + at[1], 0) / lobes.length,
      away = Math.hypot(target[0] - x, target[1] - z);
    const toward: Point = [(target[0] - x) / away, (target[1] - z) / away];
    return { bunker, x, z, toward, floor: turf(x, z) - depth };
  });

  function height(x: number, z: number) {
    let y = turf(x, z);
    for (const dig of digs) {
      const s = bunkerEdge(x, z, dig.bunker);
      if (s > 5) continue;
      const ahead = (x - dig.x) * dig.toward[0] + (z - dig.z) * dig.toward[1];
      const face = smooth(-1.5, 2.7, ahead);
      // Turf swells up behind the face, then drops by a cut lip to the sand.
      y += 0.3 * face * Math.exp(-(Math.max(0, s) ** 2) / 3);
      y -= mix(0.05, 0.13, face) * smooth(0.14, -0.02, s);
      // Steepest under the lip, easing out onto a level floor.
      const down = Math.min(1, Math.max(0, -s / 2.4));
      y = mix(y, dig.floor, 1 - (1 - down) ** 1.5);
    }
    return y;
  }

  function grass(x: number, z: number) {
    if (sand(x, z) < 1) return 0;
    const mown = Math.min(fairway(x, z), green(x, z) - 1.2);
    return mown < 2.4 ? 0 : mix(0.72, 1, smooth(3, 9, mown));
  }

  // Bigger holes get as many trees and plants for their size.
  const width = right - left,
    depth = near - far,
    size = (width * depth) / 36_750;

  // Tall plants keep clear of the lines the game aims along.
  const lines = (plan.routes ?? [{ via: [] }]).map(({ via }) => [tee, ...via, pin]);
  const offLine: Shape = (x, z) => Math.min(...lines.map((line) => path(x, z, line)));

  function plantTrees() {
    const rand = random(`${plan.seed} trees`);
    const tree = ([x, z]: Point): Tree => ({
      x,
      z,
      radius: 2.7 + 2 * rand(),
      habit: plan.habits[Math.floor(rand() * plan.habits.length)],
    });
    const result = plan.trees.map(tree);
    // The front rows hide whatever stands deeper in the woods than this.
    const deep = 30;
    for (let i = 0; i < 6000 * size && result.length < 200 * size; i++) {
      const x = left + rand() * width,
        z = near - 1 - rand() * (depth + 17);
      const inside = bounds(x, z);
      if (inside < 1 || inside > deep || sand(x, z) < 4) continue;
      // Thin the woods out behind the tee.
      if (z > tee[1] + 8 && Math.abs(x - tee[0]) < 20) continue;
      if (result.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue;
      result.push(tree([x, z]));
    }
    return result;
  }
  const trees = plantTrees();

  function plants() {
    const rand = random(`${plan.seed} plants`);
    const result: Plant[] = [];
    for (let i = 0; i < 10_000 * size; i++) {
      const x = left + 5 + rand() * (width - 10),
        z = near - 5 - rand() * (depth - 10);
      const inside = bounds(x, z);
      if (inside > 34 || Math.min(fairway(x, z), green(x, z), sand(x, z)) < 4) continue;
      // Undergrowth fills the woods and the shade of every tree in play. Golden grass
      // and shrubs drift along the edges.
      const shaded = inside > 5 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4);
      if (!shaded && (inside < -9 || offLine(x, z) < 8)) continue;
      const drift = noise(x * 0.09 + 3, z * 0.09);
      if (drift < (shaded ? 0.38 : 0.5)) continue;
      const pick = rand(),
        tall = 0.75 + 0.6 * rand();
      const kind = shaded
        ? pick < 0.8
          ? 'fern'
          : 'shrub'
        : pick < 0.12
          ? 'shrub'
          : drift > 0.78
            ? 'goldenrod'
            : pick < 0.75
              ? 'bent'
              : 'sedge';
      // Shrubs stand from knee to chest height.
      const big = kind === 'shrub' ? 1.7 * tall : tall;
      result.push({
        kind,
        x,
        z,
        yaw: rand() * 6.28,
        scale: [big, big * (0.8 + 0.4 * rand()), big],
      });
    }
    return result;
  }

  // The ground paint is added in holes/index.ts, so tests can load a hole without it.
  const venue: Omit<Venue, 'paint'> = {
    area,
    height,
    surfaces: (x, z) => [fairway(x, z), green(x, z), sand(x, z), -bounds(x, z)],
    // The cut lips of the bunkers, and the green meeting the edge of the hole.
    fine: (x, z) => bunkerSand(x, z) < 0.9 || Math.hypot(x - pin[0], z - pin[1]) < 0.8,
    grass,
    trees,
    plants: plants(),
    ...(water && { water: { level: water.level, look: water.look } }),
  };
  return {
    name: plan.name,
    par: plan.par,
    tee,
    pin,
    routes: plan.routes,
    // Sand below this is beach, and above it bunker.
    beach: water ? Math.min(...digs.map(({ floor }) => floor)) - 0.5 : -1000,
    views: plan.views,
    venue,
  };
}
