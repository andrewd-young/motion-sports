import type { Plant } from '../graphics/plants';
import { noise, random } from '../graphics/random.ts';
import type { Habit, Tree } from '../graphics/trees';
import { brim, type Stream, type Venue } from '../graphics/venue.ts';
import { box, chart, ellipse, join, mix, path, smooth, streamShape, wobble } from './shapes.ts';
import type { Ellipse, Point, Shape } from './shapes';
import type { Gallery } from './golfStands';

// Rounded lobes run together. Sand sweeps up a face on the side toward the
// target and lies almost level with the turf where players walk in.
export interface Bunker {
  lobes: Ellipse[];
  target: Point;
  depth: number;
}
// A way to play the hole other than straight at the pin: points to aim for before it.
export interface Route {
  name: string;
  via: readonly Point[];
}
// Where to drop a ball lost in some of the water, instead of where it crossed the edge. One
// hit from here or nearer is played again from the same place. Like a real one, it is no
// nearer the hole than the usual drop and still leaves the water to cross.
export interface DropZone {
  at: Point;
  water: Shape;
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
  // Only needed when there is somewhere to aim before the pin. The game starts out aimed
  // straight at it.
  routes?: Route[];
  // Height of the land alone, before tees, green, bunkers and shore are shaped into it.
  land: Shape;
  fairway: Shape;
  green: Shape;
  // Height of the green itself, and the metres from its edge to where the land has its
  // own height again, 16 unless given.
  greenTop: Shape;
  greenEase?: number;
  bunkers: Bunker[];
  // Open sand, such as dunes, that is neither a bunker nor a beach.
  sand?: Shape;
  // The edge of play. Woods grow outside it, unless they have an edge of their own.
  bounds: Shape;
  woods?: Shape;
  // Ground inside the bounds that a ball cannot be played from, such as a canyon.
  hazard?: Shape;
  drop?: DropZone;
  // Every tree in play. The woods fill themselves in.
  trees: readonly Point[];
  // Trees big enough to play around, even in a fairway.
  giants?: Tree[];
  // The kinds of tree, or the kinds that grow at a place, such as palms by the shore.
  habits: Habit[] | ((x: number, z: number) => Habit[]);
  // Metres between the trees that fill the woods, 7 unless given, and how deep the woods
  // are, 30 unless given. Those in front hide whatever stands deeper.
  spacing?: number;
  deep?: number;
  woodland?: Venue['woodland'];
  water?: Water;
  streams?: Stream[];
  // Bare rock lies inside this edge, and anywhere the land rises more steeply than this
  // many metres per metre, 0.9 unless given.
  rock?: { edge?: Shape; steep?: number; scan: NonNullable<Venue['rock']>['scan'] };
  snow?: number;
  // Fog per metre, where the air is clearer or thicker than usual. See Weather.
  haze?: number;
  time?: number;
  sunTurn?: number;
  clouds?: number;
  cloudBase?: number;
  landmark?: { kind: 'chalet' | 'pergola' | 'lookout' | 'sailboat'; at: Point; yaw: number };
  // Where people stand to watch. Most holes have nobody.
  gallery?: Gallery[];
  // Where the ground has steps too small for the usual grid, besides the bunkers.
  fine?: Venue['fine'];
  // A point to stand at, eye height, a point to face and how far above it to look: the view
  // from the tee, three from along the way, then the whole hole. All but the first are shown
  // off before play.
  views: [from: Point, eye: number, to: Point, above?: number][];
}
export type GolfHole = ReturnType<typeof golfHole>;

export interface Water {
  level: number;
  edge: Shape;
  look: NonNullable<Venue['water']>['look'];
  // Metres of sand above the waterline, metres from there to where the land has its own
  // height again, and the rise of the shore per metre. A sea beach unless given.
  beach?: number;
  bank?: number;
  slope?: number;
  // Whether only this basin is filled, because there is lower ground elsewhere.
  basin?: boolean;
}
const deepest = 6,
  // Depth of a stream, and metres from its bank to where the land has its own height.
  streamDepth = 1.2,
  streamBank = 7;

// Turn a plan into a place to play.
export function golfHole(plan: Plan) {
  const { area, tees, pin, green, bounds, bunkers, water, streams = [], giants = [] } = plan;
  const { beach = 7, bank = 30, slope: shoreSlope = 0.11 } = water ?? {};
  const { left, right, far, near } = area;
  // Where the ball is teed up, ahead of the middle.
  const tee: Point = [tees[0].at[0], tees[0].at[1] - 2];

  // Metres to the sand of each bunker. Past `nearby` only a safe lower guess, which is all
  // that anything needs there, because the exact shape is slow to work out.
  const nearby = 5;
  const bunkerEdges = bunkers.map(({ lobes }): Shape => {
    const reaches = lobes.map(
      ({ at, size }) => [at, Math.max(...size) * (1 + (nearby + 1.5) / Math.min(...size))] as const,
    );
    const reach = (c: 0 | 1, side: 1 | -1) =>
      side * Math.max(...reaches.map(([at, metres]) => side * at[c] + metres));
    const [west, east, north, south] = [reach(0, -1), reach(0, 1), reach(1, -1), reach(1, 1)];
    return (x, z) => {
      const outside = Math.max(west - x, x - east, north - z, z - south);
      if (outside > 0) return nearby + outside;
      let edge = ellipse(x, z, lobes[0]);
      for (let i = 1; i < lobes.length; i++) edge = join(edge, ellipse(x, z, lobes[i]), 3.6);
      return edge + 0.5 * wobble(x, z, 0.35);
    };
  });
  function bunkerSand(x: number, z: number) {
    let nearest = Infinity;
    for (const edge of bunkerEdges) nearest = Math.min(nearest, edge(x, z));
    return nearest;
  }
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
  // Shapes further away than this from a stream take no notice of it.
  const streamShapes = streams.map((stream) => streamShape(stream, 24 + streamBank));
  const banks: Shape = (x, z) => Math.min(...streamShapes.map((stream) => stream(x, z).edge));
  // A beach, and the bed of any water, are sand too.
  function sand(x: number, z: number, bunker = bunkerSand(x, z)) {
    let nearest = Math.min(
      bunker,
      plan.sand?.(x, z) ?? Infinity,
      water ? shoreline(x, z) - beach - (beach && 3 * wobble(x, z, 0.05)) : Infinity,
    );
    for (const stream of streamShapes) {
      // A waterfall runs over bare rock.
      const { edge, slope } = stream(x, z);
      nearest = Math.min(nearest, slope > 0.6 ? Math.max(edge, 0.5) : edge);
    }
    return nearest;
  }
  // A giant stands in a ring of rough.
  const fairway: Shape = (x, z) =>
    Math.min(
      ...tees.map(({ at, half }) => box(x, z, at, half)),
      Math.max(
        plan.fairway(x, z),
        ...giants.map((giant) => 4 - Math.hypot(x - giant.x, z - giant.z)),
      ),
    );

  // Land runs down to an even shore, and on below the water. Streams cut into it.
  function land(x: number, z: number) {
    let y = plan.land(x, z);
    const d = shoreline(x, z);
    if (water && d < bank)
      y = mix(water.level + Math.max(-deepest, shoreSlope * d), y, smooth(beach, bank, d));
    // Metres to the nearest water so far, negative in it.
    let dry = d;
    for (const stream of streamShapes) {
      const { edge, surface } = stream(x, z);
      if (edge >= streamBank) continue;
      const cut = mix(
        surface + Math.max(-streamDepth, 0.4 * edge),
        y,
        smooth(0.5, streamBank, edge),
      );
      // Its banks sink where it meets other water, or they would stand in it as bars.
      y = mix(Math.min(y, cut), cut, smooth(0, 7, dry));
      dry = Math.min(dry, edge);
    }
    return y;
  }
  const teeLevels = tees.map(({ at, raise }) => land(...at) + raise);

  const { greenEase = 16 } = plan;

  // The ground with its tees and green, before any sand is dug out.
  function turf(x: number, z: number) {
    let y = land(x, z);
    tees.forEach(({ at, half, ease }, i) => {
      y = mix(teeLevels[i], y, smooth(0.6, ease, box(x, z, at, half)));
    });
    const g = green(x, z);
    return g < greenEase ? mix(plan.greenTop(x, z), y, smooth(1.5, greenEase, g)) : y;
  }

  const digs = bunkers.map((bunker, i) => {
    const { lobes, target, depth } = bunker;
    const x = lobes.reduce((sum, { at }) => sum + at[0], 0) / lobes.length,
      z = lobes.reduce((sum, { at }) => sum + at[1], 0) / lobes.length,
      away = Math.hypot(target[0] - x, target[1] - z);
    const toward: Point = [(target[0] - x) / away, (target[1] - z) / away];
    return { edge: bunkerEdges[i], x, z, toward, floor: turf(x, z) - depth };
  });

  function height(x: number, z: number) {
    let y = turf(x, z);
    for (const dig of digs) {
      const s = dig.edge(x, z);
      if (s >= nearby) continue;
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

  // Reaches a little past the bank, because the ground can dip there.
  function waterline(x: number, z: number) {
    let level = water && (!water.basin || shoreline(x, z) < brim) ? water.level : -Infinity;
    for (const stream of streamShapes) {
      const { edge, surface } = stream(x, z);
      if (edge < 1) level = Math.max(level, surface);
    }
    return level;
  }
  // Metres to where the ground meets water, negative in it. Exact only at the edge, and
  // never further than it is. Shaping a green or tee can move that edge a few metres.
  function shore(x: number, z: number) {
    const d = Math.min(shoreline(x, z), banks(x, z)),
      strayed = 12;
    if (Math.abs(d) > 2 * strayed) return d - Math.sign(d) * strayed;
    const level = waterline(x, z);
    return level === -Infinity ? Math.max(0.1, d) : 0.4 * (height(x, z) - level);
  }

  const { rock } = plan;
  // Mown turf is kept clear of it.
  function rockEdge(x: number, z: number) {
    const { edge, steep = 0.9 } = rock!,
      reach = 0.6,
      y = height(x, z);
    const rise = Math.hypot(height(x + reach, z) - y, height(x, z + reach) - y) / reach;
    return Math.max(
      Math.min(edge?.(x, z) ?? Infinity, 4 * (steep - rise)),
      2 - Math.min(fairway(x, z), green(x, z)),
    );
  }

  // Metres to rock or snow. Tufts grow as the player moves, too often to measure the land.
  const { snow = Infinity } = plan;
  const barren =
    (rock || plan.snow !== undefined) &&
    chart(
      (x, z) => Math.min(rock ? rockEdge(x, z) : Infinity, snow - 4 - height(x, z), 100),
      { left: left - 60, right: right + 60, far: far - 60, near: near + 60 },
      1,
    );
  function grass(x: number, z: number, cropped = false) {
    const bunker = bunkerSand(x, z);
    if (bunker < 1) return 0;
    const edge = sand(x, z, bunker);
    if (edge < 0) return 0;
    const putting = green(x, z);
    const mown = Math.min(fairway(x, z), putting - 1.2);
    if (cropped) return putting > 0 && mown < 2.4 ? 1 : 0;
    if (mown < 2.4) return 0;
    // Little grows through fallen needles.
    const bare = plan.woodland === 'needles' ? 0.95 * smooth(-3, 6, bounds(x, z)) : 0,
      tufts = mix(0.72, 1, smooth(3, 9, mown)) * (1 - bare) * smooth(-0.4, 1.6, edge);
    return barren ? tufts * smooth(-0.1, 0.9, barren(x, z)) : tufts;
  }

  // Bigger holes get as many trees and plants for their size.
  const width = right - left,
    depth = near - far,
    size = (width * depth) / 36_750;

  // Tall plants keep clear of the routes, but can stand in the way of a shot straight at
  // the pin on a hole that has them.
  const lines = (plan.routes ?? [{ via: [] }]).map(({ via }) => [tee, ...via, pin]);
  const offLine: Shape = (x, z) => Math.min(...lines.map((line) => path(x, z, line)));

  // Trees by the square they stand in, so only those nearby are measured.
  const { spacing = 7 } = plan,
    squares = new Map<string, Tree[]>();
  const square = (x: number, z: number) => `${Math.floor(x / spacing)},${Math.floor(z / spacing)}`;
  function stand(tree: Tree) {
    const at = square(tree.x, tree.z);
    squares.set(at, [...(squares.get(at) ?? []), tree]);
  }
  // Works for up to a square's width.
  const treeWithin = (metres: number, x: number, z: number) =>
    [-1, 0, 1].some((i) =>
      [-1, 0, 1].some((j) =>
        squares
          .get(square(x + i * spacing, z + j * spacing))
          ?.some((t) => Math.hypot(t.x - x, t.z - z) < metres),
      ),
    );

  function plantTrees() {
    const rand = random(`${plan.seed} trees`);
    const tree = ([x, z]: Point): Tree => {
      const habits = typeof plan.habits === 'function' ? plan.habits(x, z) : plan.habits;
      // Keep nearby trees of a similar age, with smaller recruits between them.
      const age = noise(x * 0.048, z * 0.048 + 6),
        vigor = rand(),
        habit = habits[Math.floor(rand() * habits.length)];
      const radius =
        habit === 'pine' || habit === 'palm'
          ? 1.35 + 1.45 * age + 2.95 * vigor
          : 2.3 + 0.85 * age + 2 * vigor;
      return { x, z, radius, habit };
    };
    const result = [...plan.trees.map(tree), ...giants];
    const { deep = 30 } = plan,
      crowd = size * (7 / spacing) ** 2;
    result.forEach(stand);
    for (let i = 0; i < 6000 * crowd && result.length < 200 * crowd; i++) {
      const x = left + rand() * width,
        z = near - 1 - rand() * (depth + 17);
      const inside = plan.woods ? -plan.woods(x, z) : bounds(x, z);
      if (inside < 1 || (!plan.woods && inside > deep) || sand(x, z) < 4) continue;
      // Leave glades between stands. Keep the authored trees in play.
      if (noise(x * 0.036 + 9, z * 0.036) < 0.27) continue;
      if (Math.min(fairway(x, z), green(x, z)) < 3) continue;
      if (rock && rockEdge(x, z) < 1) continue;
      // Thin the woods out behind the tee.
      if (z > tee[1] + 8 && Math.abs(x - tee[0]) < 20) continue;
      if (treeWithin(spacing, x, z)) continue;
      const next = tree([x, z]);
      result.push(next);
      stand(next);
    }
    return result;
  }
  const trees = plantTrees();

  function plants() {
    const rand = random(`${plan.seed} plants`);
    const result: Plant[] = [];
    const coast = water?.look === 'sea';
    // Spend the samples in small colonies. Seedlings sit below the parent plant.
    function clump(kind: Plant['kind'], x: number, z: number, scale: number) {
      const count = kind === 'shrub' ? 1 : 1 + Math.floor(rand() * 3);
      const turn = rand() * 6.28;
      for (let j = 0; j < count; j++) {
        const yaw = turn + 2.4 * j,
          reach = j ? 0.45 + 0.65 * rand() : 0,
          span = scale * (j ? 0.45 + 0.37 * rand() : 1);
        result.push({
          kind,
          x: x + Math.cos(yaw) * reach,
          z: z + Math.sin(yaw) * reach,
          yaw,
          scale: [span, span * (0.69 + 0.6 * rand()), span * (0.75 + 0.5 * rand())],
        });
      }
    }
    for (let i = 0; i < 5700 * size; i++) {
      const x = left + 5 + rand() * (width - 10),
        z = near - 5 - rand() * (depth - 10);
      const inside = bounds(x, z),
        drift = noise(x * 0.09 + 3, z * 0.09);
      if (inside > 34 || drift < 0.36 || Math.min(fairway(x, z), green(x, z)) < 4) continue;
      const bunker = bunkerSand(x, z),
        edge = sand(x, z, bunker);
      if (edge < -2 || (rock && rockEdge(x, z) < 1)) continue;
      if (plan.snow !== undefined && height(x, z) > plan.snow - 4) continue;
      if (edge < 4) {
        // Rushes follow fresh water, dry grass straddles the dune and beach edges.
        if (drift < 0.48 || bunker < 4) continue;
        const dry = coast || (plan.sand && plan.sand(x, z) < 4);
        if ((!dry && edge < 0.65) || offLine(x, z) < 6) continue;
        clump(dry ? 'tussock' : 'rush', x, z, 0.62 + rand() * 0.65);
        continue;
      }
      const shaded = inside > 5 || (plan.woods?.(x, z) ?? 1) < 0 || treeWithin(4, x, z);
      const pick = rand(),
        scale = 0.74 + rand() * 0.94;
      if (shaded) {
        if (pick < 0.3) clump('shrub', x, z, 1.68 * scale);
        else clump(coast ? 'rosette' : 'fern', x, z, scale);
      } else if (inside >= -9 && drift > 0.5 && offLine(x, z) >= 8) {
        if (pick < 0.14) clump('shrub', x, z, 1.35 * scale);
        else if (drift > 0.78) clump(plan.snow ? 'ironweed' : 'goldenrod', x, z, scale);
        else clump(pick < 0.7 ? 'bent' : 'sedge', x, z, scale);
      }
    }
    return result;
  }

  // Keep loose rocks a few metres back from the edge of play.
  const outside = (x: number, z: number) => bounds(x, z) - 6;

  // The ground paint is added in holes/index.ts, so tests can load a hole without it.
  const venue: Omit<Venue, 'paint'> = {
    area,
    height,
    surfaces: (x, z) => [
      fairway(x, z),
      green(x, z),
      sand(x, z),
      Math.min(-bounds(x, z), plan.hazard?.(x, z) ?? Infinity),
    ],
    // The cut lips of the bunkers, and the green meeting the edge of the hole.
    fine: (x, z) =>
      bunkerSand(x, z) < 0.9 || Math.hypot(x - pin[0], z - pin[1]) < 0.8 || !!plan.fine?.(x, z),
    grass,
    trees,
    plants: plants(),
    ...(rock && { rock: { edge: rockEdge, scan: rock.scan, outside } }),
    woodland: plan.woodland,
    treeLine:
      plan.woodland === 'needles' || plan.snow !== undefined
        ? (x, z) => bounds(x, z) >= 38 && sand(x, z) >= 3
        : undefined,
    snow: plan.snow,
    ...(water && {
      water: {
        level: water.level,
        look: water.look,
        ...(water.basin && { within: shoreline }),
      },
    }),
    streams,
    ...((water || streams.length > 0) && { waterline }),
  };
  return {
    name: plan.name,
    par: plan.par,
    tee,
    pin,
    routes: plan.routes,
    shore,
    hazard: plan.hazard,
    bounds,
    drop: plan.drop,
    haze: plan.haze,
    time: plan.time,
    sunTurn: plan.sunTurn,
    clouds: plan.clouds,
    cloudBase: plan.cloudBase,
    landmark: plan.landmark,
    gallery: plan.gallery,
    // Circles around the raked sand, as x, z and radius. The rest is beach, bed or desert.
    raked: bunkers.flatMap(({ lobes }) =>
      lobes.map(({ at, size }) => [...at, Math.max(...size) + 2] as const),
    ),
    desert: !!plan.sand,
    views: plan.views,
    venue,
  };
}
