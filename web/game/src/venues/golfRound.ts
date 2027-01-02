import {
  fullBackswing,
  sizes,
  type Practice,
  type ShotState,
  type Choice,
} from 'shared/golf/messages';
import {
  clubs,
  driver,
  fly,
  green,
  launch,
  putter,
  puttSpeed,
  puttSteer,
  puttTurn,
  radius,
  surfaceAt,
  type Club,
  type Ground,
  type Shot,
  type Surface,
} from './golfFlight.ts';
import type { DropZone, Route } from './golfHole.ts';
import type { Strike } from './golfSwing.ts';
import { mix, path, type Shape } from './shapes.ts';

// The rules of a hole and the choices made for the player: where the ball is
// played from, which way they face and which club they hold. No rendering.

type Spot = readonly [x: number, y: number, z: number];
type Hole = readonly [x: number, z: number];

// How fast a swing of each size usually turns, in degrees a second, for judging how far
// each club goes. In two recorded sessions, 10 full swings averaged 715 (587-829) from
// 238° back and 10 half swings 537 (438-629) from 128°. That fits a speed of about
// 700 * size^0.45, a full one being 240° back. Swings under a half are below the
// recordings, so those are only read off that curve.
export const usual = (size: number) => ({
  backswing: size * fullBackswing,
  speed: 700 * size ** 0.45,
});
// A ball this far into a hazard cannot be played. Any nearer its edge, it can.
const playable = 4;
// The longest club but the putter, which the rules measure a drop with.
const clubLength = 1.14;
// This close to a point on the way to the pin, aim for the next. Wide enough that a
// weak drive is not followed by a chip to where it should have finished.
const reached = 60;
const offTee = clubs,
  offGround = clubs.filter((club) => club !== driver);
// How every hole starts. The better way to play it is for the player to find.
const direct: Route = { name: 'At the pin', via: [] };

const level: Ground = { height: () => 0, surfaces: () => [-9, 9, 9, 9] };
const away = ({ path }: Shot, i = path.length - 3) =>
  Math.hypot(path[i] - path[0], path[i + 2] - path[2]);
// How far a swing goes on level ground without wind or curve, with the ball starting
// in a lie of this power.
const travel = ({ backswing, speed }: Pick<Strike, 'backswing' | 'speed'>, club: Club, power = 1) =>
  away(fly(level, [0, radius, 0], launch({ backswing, speed, aim: 0, curve: 0 }, club, power)));
// The same for a usual swing of each size, kept because working them out is slow.
const reaches: Record<string, readonly number[]> = {};
const reach = (club: Club, power: number) =>
  (reaches[`${club.name} ${power}`] ??= sizes.map((size) => travel(usual(size), club, power)));
// The usual swing that goes this many metres, or a full one if none does.
export function sizeFor(distance: number, club: Club, power: number) {
  const distances = reach(club, power);
  if (distance >= distances.at(-1)!) return 1;
  // Close in from the two known swings either side.
  const i = distances.findIndex((each) => each > distance);
  let [low, near] = i ? [sizes[i - 1] as number, distances[i - 1]] : [0, 0],
    [high, far] = [sizes[i] as number, distances[i]],
    size = high;
  for (let tries = 0; tries < 4; tries++) {
    size = mix(low, high, (distance - near) / (far - near));
    const went = travel(usual(size), club, power);
    if (Math.abs(went - distance) < 0.3) break;
    if (went < distance) [low, near] = [size, went];
    else [high, far] = [size, went];
  }
  return size;
}
const nearest = (distances: readonly number[], to: number) =>
  distances.reduce(
    (best, distance, i) => (Math.abs(distance - to) < Math.abs(distances[best] - to) ? i : best),
    0,
  );

// A ball comes down at 45 to 50 degrees, so each metre up to where it lands plays about this
// much longer, and each metre down shorter.
const uphill = 0.55;

// Radians from -z toward +x.
const toward = (x: number, z: number) => Math.atan2(x, -z);

// The speed that rolls a putt just past the hole along its best line, allowing for the
// slope. That line is left for the player to find.
function paceTo(ground: Ground, from: Spot, hole: Hole) {
  const x = hole[0] - from[0],
    z = hole[1] - from[2],
    distance = Math.hypot(x, z),
    straight = toward(x, z),
    past = 0.5;
  let heading = straight,
    speed = Math.sqrt(2 * green.drag * (distance + past));
  for (let i = 0; i < 8; i++) {
    const shot = fly(ground, from, { speed, loft: 0, spin: 0, tilt: 0 }, heading),
      { path } = shot;
    let k = 0;
    while (k < path.length - 3 && away(shot, k) < distance) k += 3;
    // Turn by how far it was off line when level with the hole.
    const off = straight - toward(path[k] - path[0], path[k + 2] - path[2]),
      missed = Math.atan2(Math.sin(off), Math.cos(off)),
      short = distance + past - away(shot);
    // Close to the middle of the hole, and near enough in pace.
    if (Math.abs(missed) * distance < 0.02 && Math.abs(short) < 0.1) break;
    heading += missed;
    // How far a putt rolls grows with its speed squared.
    speed = Math.sqrt(Math.max(0.1, speed * speed + 2 * green.drag * short));
  }
  return speed;
}

// How a putt climbs from the ball to the hole, and leans to the right on the way.
function slopeTo({ height }: Ground, [x, , z]: Spot, hole: Hole) {
  const dx = hole[0] - x,
    dz = hole[1] - z,
    distance = Math.hypot(dx, dz) || 1,
    samples = 8,
    width = 0.25;
  const rightX = (-dz / distance) * width,
    rightZ = (dx / distance) * width;
  let side = 0;
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples,
      px = x + t * dx,
      pz = z + t * dz;
    side += height(px + rightX, pz + rightZ) - height(px - rightX, pz - rightZ);
  }
  return { climb: height(...hole) - height(x, z), side: side / (2 * width * samples) };
}

// The same ground, measured every quarter of a metre and only where asked. Real venues
// are too slow to fly a shot over again each time the player turns.
function sketch({ height, surfaces, rock, waterline, trees }: Ground): Ground {
  const cell = 0.25,
    heights = new Map<number, number>(),
    edges = new Map<number, ReturnType<Ground['surfaces']>>();
  const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
  function corner(i: number, j: number) {
    const k = key(i, j);
    let y = heights.get(k);
    if (y === undefined) heights.set(k, (y = height(i * cell, j * cell)));
    return y;
  }
  return {
    rock,
    waterline,
    trees,
    // The preview and actual strike share the exact same tree bases.
    treeHeight: height,
    height(x, z) {
      const i = Math.floor(x / cell),
        j = Math.floor(z / cell),
        t = z / cell - j;
      return mix(
        mix(corner(i, j), corner(i, j + 1), t),
        mix(corner(i + 1, j), corner(i + 1, j + 1), t),
        x / cell - i,
      );
    },
    surfaces(x, z) {
      const i = Math.round(x / cell),
        j = Math.round(z / cell),
        k = key(i, j);
      let known = edges.get(k);
      if (!known) edges.set(k, (known = surfaces(i * cell, j * cell)));
      return known;
    },
  };
}

export interface Stance {
  at: Spot;
  teed: boolean;
  // Radians from -z toward +x, with the player's own turn included.
  heading: number;
  // Degrees the player has turned from the line the game suggests, positive right.
  turn: number;
  club: Club;
  // The clubs that can be played from here, and where this one is among them, or -1
  // for the putter.
  bag: readonly Club[];
  clubIndex: number;
  lie: Surface;
  // Metres to the pin, and to the place being played for, which may be short of it.
  toPin: number;
  toTarget: number;
  // The same distance to the target on level ground, longer uphill and shorter downhill.
  plays: number;
  // The way being played, while there is more than one from here.
  route?: string;
  // How far a full swing should go, or for a putt, how fast to turn the club.
  full: number;
  // The share of the club's usual distance this lie leaves.
  share: number;
  // Metres each of `sizes` should go with this club from this lie. Empty for a putt.
  distances: readonly number[];
  // Metres this shot is meant to go, and where it would stop on this ground in still air.
  meant: number;
  target: Hole;
  // For a putt, the slope to the hole.
  slope?: ShotState['slope'];
}

// What the game suggests from where the ball lies.
type Suggestion = Pick<
  Stance,
  'teed' | 'heading' | 'bag' | 'club' | 'lie' | 'toPin' | 'toTarget' | 'plays' | 'route' | 'slope'
> & {
  // Metres per second off the putter.
  pace?: number;
};
// How far a player has got, for another round to carry on from.
export interface Progress {
  strokes: number;
  holed: boolean;
  ball: Spot;
}
interface Standing extends Progress {
  route: number;
  choice: Choice;
  // Both are worked out when first asked for. Finding the pace of a putt can drop
  // frames, so it is done before the ball is hit.
  suggested?: Suggestion;
  stance?: Stance;
}

// Water and hazards are what the rules call penalty areas.
export type Result = 'lies' | 'out' | 'water' | 'hazard' | 'holed';

export function golfRound(
  ground: Ground,
  tee: Spot,
  pin: Hole,
  // Other ways to play the hole, for a player who asks for them.
  others: readonly Route[] = [],
  // Metres per second along x and z. Read once for each shot.
  wind?: () => readonly [x: number, z: number],
  // Metres to the edge of any other ground a ball cannot be played from, negative in it.
  hazard?: Shape,
  // Metres past the edge of the course, negative on it. The fourth edge of the ground also
  // leaves out any hazard, so a hole with one has to give this.
  bounds: Shape = (x, z) => -ground.surfaces(x, z)[3],
  zone?: DropZone,
  from?: Progress,
) {
  const routes = [direct, ...others];
  const start: Standing = { strokes: 0, route: 0, holed: false, ball: tee, choice: {} };
  let now: Standing = { ...start },
    // How things stood before the last shot.
    before: Standing | undefined;
  if (from) {
    const { strokes, holed, ball } = from;
    // Played again from the tee, it is still the tee.
    now = { ...now, strokes, holed, ball: ball.every((v, i) => v === tee[i]) ? tee : ball };
  }
  const sketched = sketch(ground);
  const suggested = () => (now.suggested ??= suggest(now.ball));
  const stance = () => (now.stance ??= address(now.ball, suggested()));
  // Start the choices over from a new suggestion.
  function reconsider() {
    now.choice = {};
    now.suggested = now.stance = undefined;
  }

  // The club whose full swing finishes nearest this many metres away. Closer than the
  // last one goes, a shorter swing does.
  const clubFor = (away: number, { power }: Surface, bag: readonly Club[]) =>
    nearest(
      bag.map((club) => reach(club, power)[sizes.indexOf(1)]),
      away,
    );

  // The level distance that asks for the same shot as this one, up or down to a place.
  const playsLike = ([x, , z]: Spot, to: Hole) => {
    const away = Math.hypot(to[0] - x, to[1] - z);
    return Math.max(0.3 * away, away + uphill * (ground.height(...to) - ground.height(x, z)));
  };

  // The end of whichever leg of the route is nearest, or of the one after it.
  function target(x: number, z: number, { via }: Route): Hole {
    const stops = [[tee[0], tee[2]] as const, ...via, pin];
    const legs = stops.slice(1).map((stop, i) => path(x, z, [stops[i], stop]));
    // Past a corner both legs are equally near, so take the later one.
    const least = Math.min(...legs) + 0.01,
      next = legs.findLastIndex((leg) => leg <= least) + 1,
      [tx, tz] = stops[next];
    return Math.hypot(tx - x, tz - z) < reached ? (stops[next + 1] ?? pin) : stops[next];
  }

  function suggest(at: Spot): Suggestion {
    const [x, , z] = at,
      lie = surfaceAt(ground, x, z),
      teed = at === tee,
      bag = teed ? offTee : offGround,
      toPin = Math.hypot(pin[0] - x, pin[1] - z);
    // Putt from the collar of the green too.
    if (ground.surfaces(x, z)[1] < 1.2 && lie.power === 1) {
      // Aim at the hole. Reading the break is up to the player.
      const heading = toward(pin[0] - x, pin[1] - z),
        pace = paceTo(ground, at, pin),
        slope = slopeTo(ground, at, pin);
      return {
        teed,
        heading,
        bag,
        club: putter,
        lie,
        toPin,
        toTarget: toPin,
        plays: toPin,
        slope,
        pace,
      };
    }
    const route = routes[now.route],
      goal = target(x, z, route),
      toTarget = Math.hypot(goal[0] - x, goal[1] - z);
    const plays = playsLike(at, goal),
      club = bag[clubFor(plays, lie, bag)];
    const choice = routes.some((other) => target(x, z, other) !== goal);
    return {
      teed,
      heading: toward(goal[0] - x, goal[1] - z),
      bag,
      club,
      lie,
      toPin,
      toTarget,
      plays,
      ...(choice && { route: route.name }),
    };
  }

  // The suggestion with the player's choices made. Turning asks for this many times
  // a second.
  function address(at: Spot, { pace, ...suggestion }: Suggestion): Stance {
    const { choice } = now,
      { lie, toPin, bag } = suggestion,
      turn = choice.turn ?? 0,
      heading = suggestion.heading + (turn * Math.PI) / 180;
    const ahead = (metres: number): Hole => [
      at[0] + metres * Math.sin(heading),
      at[2] - metres * Math.cos(heading),
    ];
    if (pace !== undefined) {
      return {
        ...suggestion,
        at,
        heading,
        turn,
        clubIndex: -1,
        // A softer stroke than this may not count. See `putting` in golfSwing.ts.
        full: Math.max(30, puttTurn(pace)),
        share: 1,
        distances: [],
        meant: toPin,
        target: ahead(toPin),
      };
    }
    const club = choice.club === undefined ? suggestion.club : bag[choice.club],
      toTarget = choice.goal ?? suggestion.toTarget,
      plays = choice.goal ?? suggestion.plays,
      distances = reach(club, lie.power),
      full = distances[sizes.indexOf(1)],
      meant = Math.min(plays, full);
    const strike = { ...usual(sizeFor(meant, club, lie.power)), curve: 0, aim: 0 },
      [x, , z] = fly(sketched, at, launch(strike, club, lie.power), heading, pin).path.subarray(-3);
    return {
      ...suggestion,
      at,
      heading,
      turn,
      club,
      clubIndex: bag.indexOf(club),
      toTarget,
      plays,
      full,
      share: full / reach(club, 1)[sizes.indexOf(1)],
      distances,
      meant,
      target: [x, z],
    };
  }

  const fromPin = (x: number, z: number) => Math.hypot(x - pin[0], z - pin[1]);
  // Above zero outside every penalty area. Only the sign means the same everywhere: it is
  // a height above water, but a distance from a hazard.
  const clear: Shape = (x, z) =>
    Math.min(
      ground.height(x, z) - (ground.waterline?.(x, z) ?? -Infinity),
      hazard?.(x, z) ?? Infinity,
    );
  // The best lie within this many metres of a point, no nearer the hole than it, in bounds
  // and out of any penalty area. Undefined if there is none.
  function dropNear([x, z]: Hole, within: number): Spot | undefined {
    const least = fromPin(x, z),
      around = 24;
    let best: Spot | undefined,
      most = -Infinity;
    for (const share of [1, 0.6, 0.2])
      for (let i = 0; i < around; i++) {
        const angle = (2 * Math.PI * i) / around,
          atX = x + share * within * Math.cos(angle),
          atZ = z + share * within * Math.sin(angle);
        // Before measuring the ground, which is slow.
        if (fromPin(atX, atZ) < least) continue;
        const room = clear(atX, atZ);
        if (room <= 0 || ground.surfaces(atX, atZ)[3] <= 0) continue;
        // The lie matters most, then being well clear of the edge.
        const worth = 100 * surfaceAt(ground, atX, atZ).power + Math.min(room, within);
        if (worth <= most) continue;
        most = worth;
        best = [atX, ground.height(atX, atZ) + radius, atZ];
      }
    return best;
  }
  // Where to drop a ball that ended in a penalty area (rule 17.1d). Undefined when playing
  // again from the same place is as near the hole.
  function relief({ path }: Shot, [fromX, , fromZ]: Spot): Spot | undefined {
    // Where it last crossed the edge, whether in the air or along the ground.
    let i = path.length - 3;
    while (i >= 0 && clear(path[i], path[i + 2]) <= 0) i -= 3;
    if (i < 0) return;
    const crossed = [path[i], path[i + 2]] as const,
      away = fromPin(...crossed),
      before = fromPin(fromX, fromZ);
    // A committee can have a drop zone take the place of every way but playing again from the
    // same place (procedure 2I). The edge of its water is only good to a few metres.
    const endX = path[path.length - 3],
      endZ = path[path.length - 1];
    if (zone && zone.water(endX, endZ) < 3) {
      const [x, z] = zone.at;
      return fromPin(x, z) < before ? [x, ground.height(x, z) + radius, z] : undefined;
    }
    // Within two clubs of there. If that is all water or nearer the hole, as on the far side
    // of a pond, then within one of the first playable point straight back from the hole.
    let spot = dropNear(crossed, 2 * clubLength);
    for (let back = away + 1; !spot && back < before; back++) {
      const x = mix(pin[0], crossed[0], back / away),
        z = mix(pin[1], crossed[1], back / away);
      if (clear(x, z) > 0 && ground.surfaces(x, z)[3] > 0) spot = dropNear([x, z], clubLength);
    }
    return spot && fromPin(spot[0], spot[2]) < before ? spot : undefined;
  }

  return {
    strokes: () => now.strokes,
    progress: (): Progress => ({ strokes: now.strokes, holed: now.holed, ball: now.ball }),
    stance,
    // Aim along the next way to the pin, or the one before.
    turn(by: 1 | -1) {
      now.route = (now.route + by + routes.length) % routes.length;
      reconsider();
    },
    // Change the club, the direction or how far to play. Whatever is left out stays. Choices come from the network, so skip any that make no sense.
    aim({ club, goal, turn, to }: Choice) {
      const choice = { ...now.choice },
        { bag, club: held } = stance(),
        putting = held === putter;
      if (to && Number.isFinite(to[0]) && Number.isFinite(to[1])) {
        const { at, lie, clubIndex, distances } = stance(),
          x = to[0] - at[0],
          z = to[1] - at[2],
          away = putting ? Math.hypot(x, z) : playsLike(at, to);
        // Whole degrees, or halves for a putt.
        const fine = putting ? 2 : 1;
        turn = Math.round((fine * (toward(x, z) - suggested().heading) * 180) / Math.PI) / fine;
        // Keep the club in hand if a full swing goes about that far.
        club =
          Math.abs(distances.at(-1)! - away) < Math.max(4, 0.05 * away)
            ? clubIndex
            : clubFor(away, lie, bag);
        goal = away;
      }
      if (!putting) {
        if (Number.isInteger(club) && bag[club!]) choice.club = club;
        if (Number.isFinite(goal) && goal! > 0) choice.goal = goal;
      }
      if (Number.isFinite(turn)) {
        const around = turn! % 360;
        choice.turn = around > 180 ? around - 360 : around < -180 ? around + 360 : around;
      }
      now.choice = choice;
      now.stance = undefined;
    },
    // Measure a swing without playing the ball.
    practice({ backswing, speed }: Strike): Practice {
      const { club, lie, meant, full, plays } = stance();
      // A putt rolls as far as the ball's speed squared, so this allows for the slope the
      // suggested pace was worked out on.
      if (club === putter) {
        const distance = meant * (puttSpeed(speed) / puttSpeed(full)) ** 2;
        return { distance, meant, backswing, speed, expected: full };
      }
      const distance = travel({ backswing, speed }, club, lie.power),
        // When the club falls short of the target, anything between the two is right.
        right = Math.min(Math.max(distance, meant), plays);
      // Distance grows about as fast as speed does.
      return { distance, meant, backswing, speed, expected: (speed * right) / distance };
    },
    // Play a stroke, count it and work out where the next is played from.
    play(strike: Strike): { shot: Shot; result: Result } {
      const { at, heading: line, club, lie } = stance(),
        off = launch(strike, club, lie.power),
        putt = club === putter;
      // The game aims, and the player has to swing along that line.
      const heading = line + ((putt ? puttSteer : 1) * strike.aim * Math.PI) / 180;
      const shot = fly(ground, at, off, heading, pin, putt ? undefined : wind?.());
      const [x, y, z] = shot.path.subarray(-3);
      before = { ...now };
      now.strokes++;
      if (shot.holed) {
        now.holed = true;
        return { shot, result: 'holed' };
      }
      let result: Result = 'lies';
      // All of the ball has to be past the edge (rule 18.2a). Water and hazards out there are
      // not part of the course, so they give no drop.
      if (bounds(x, z) > radius) result = 'out';
      else if (shot.wet) result = 'water';
      else if ((hazard?.(x, z) ?? Infinity) < -playable) result = 'hazard';
      let next: Spot | undefined = [x, y, z];
      if (result !== 'lies') {
        now.strokes++;
        // Out of bounds is always played again from the same place (rule 18.2).
        next = result === 'out' ? undefined : relief(shot, at);
      }
      if (next) {
        now.ball = next;
        reconsider();
      }
      return { shot, result };
    },
    // Take back the last shot, with its strokes and choices. Returns whether there was
    // one. Only the last is kept.
    undo() {
      if (!before) return false;
      now = before;
      before = undefined;
      return true;
    },
    restart() {
      now = { ...start };
      before = undefined;
    },
  };
}

export type Round = ReturnType<typeof golfRound>;
