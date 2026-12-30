import {
  clubs,
  fly,
  green,
  launch,
  putter,
  puttPace,
  radius,
  steer,
  surfaceAt,
  type Club,
  type Ground,
  type Shot,
  type Surface,
} from './golfFlight.ts';
import type { Route } from './golfHole.ts';
import type { Strike } from './golfSwing.ts';
import { path } from './shapes.ts';

// The rules of a hole and the choices made for the player: where the ball is
// played from, which way they face and which club they hold. No rendering.

type Spot = readonly [x: number, y: number, z: number];
type Hole = readonly [x: number, z: number];

// A usual full swing, for judging how far each club goes.
const full = { backswing: 240, speed: 700, aim: 0, curve: 0 };
// The fourth edge a golf venue gives is the open ground between the trees. A
// ball further into the woods than this is lost.
const findable = 4;
// This close to a point on the way to the pin, aim for the next.
const reached = 25;
const direct: readonly Route[] = [{ name: 'At the pin', via: [] }];

const level: Ground = { height: () => 0, surfaces: () => [-9, 9, 9, 9] };
const away = ({ path }: Shot, i = path.length - 3) =>
  Math.hypot(path[i] - path[0], path[i + 2] - path[2]);
// How far a full swing goes on level fairway, with the ball starting in this lie.
export const reach = (club: Club, power: number) =>
  away(fly(level, [0, radius, 0], launch(full, club, power)));

// Radians from -z toward +x.
const toward = (x: number, z: number) => Math.atan2(x, -z);

// Find the line that rolls a putt over the hole, allowing for the slope. Players
// cannot aim, so without this a good stroke would still miss. Also finds the
// pace to roll just past the hole, unless given the pace of a real stroke and
// a line to start from.
export function readPutt(
  ground: Ground,
  from: Spot,
  hole: Hole,
  struck?: { speed: number; heading: number },
) {
  const x = hole[0] - from[0],
    z = hole[1] - from[2],
    distance = Math.hypot(x, z),
    straight = toward(x, z),
    past = 0.5;
  let heading = struck?.heading ?? straight,
    speed = struck?.speed ?? Math.sqrt(2 * green.drag * (distance + past));
  for (let i = 0; i < 8; i++) {
    const shot = fly(ground, from, { speed, loft: 0, spin: 0, tilt: 0 }, heading, struck && hole),
      { path } = shot;
    if (shot.holed) break;
    let k = 0;
    while (k < path.length - 3 && away(shot, k) < distance) k += 3;
    // Turn by how far it was off line when level with the hole.
    const off = straight - toward(path[k] - path[0], path[k + 2] - path[2]),
      missed = Math.atan2(Math.sin(off), Math.cos(off)),
      short = struck ? 0 : distance + past - away(shot);
    // Close to the middle of the hole, and near enough in pace.
    if (Math.abs(missed) * distance < 0.02 && Math.abs(short) < 0.1) break;
    heading += missed;
    // How far a putt rolls grows with its speed squared.
    speed = Math.sqrt(Math.max(0.1, speed * speed + 2 * green.drag * short));
  }
  return { heading, speed };
}

export interface Stance {
  at: Spot;
  teed: boolean;
  heading: number;
  club: Club;
  lie: Surface;
  // Metres to the pin, and to the point being aimed for, which may be short of it.
  toPin: number;
  toTarget: number;
  // The way being played, while there is more than one from here.
  route?: string;
  // How far a full swing should go, or for a putt, how fast to turn the club.
  full: number;
  // The share of the club's usual distance this lie leaves.
  share: number;
}

export type Result = 'lies' | 'lost' | 'water' | 'holed';

export function golfRound(ground: Ground, tee: Spot, pin: Hole, routes: readonly Route[] = direct) {
  let strokes = 0,
    route = 0,
    holed = false,
    ball = tee,
    // Worked out when first asked for. The full read of a putt can drop frames, so it
    // is done before the ball is hit, which leaves only a shorter one for the strike.
    known: Stance | undefined;
  const stance = () => (known ??= address(ball));

  // The end of whichever leg of the route is nearest, or of the one after it.
  function target(x: number, z: number, { via }: Route): Hole {
    const stops = [[tee[0], tee[2]] as const, ...via, pin];
    const legs = stops.slice(1).map((stop, i) => path(x, z, [stops[i], stop]));
    // Past a corner both legs are equally near, so take the later one.
    const nearest = Math.min(...legs) + 0.01,
      next = legs.findLastIndex((leg) => leg <= nearest) + 1,
      [tx, tz] = stops[next];
    return Math.hypot(tx - x, tz - z) < reached ? (stops[next + 1] ?? pin) : stops[next];
  }

  function address(at: Spot): Stance {
    const [x, , z] = at,
      lie = surfaceAt(ground, x, z),
      teed = at === tee,
      toPin = Math.hypot(pin[0] - x, pin[1] - z);
    const goal = target(x, z, routes[route]),
      toTarget = Math.hypot(goal[0] - x, goal[1] - z);
    // Putt from the collar of the green too.
    if (ground.surfaces(x, z)[1] < 1.2 && lie.power === 1) {
      const { heading, speed } = readPutt(ground, at, pin);
      return {
        at,
        teed,
        heading,
        club: putter,
        lie,
        toPin,
        toTarget: toPin,
        full: speed / puttPace,
        share: 1,
      };
    }
    // The club whose full swing finishes nearest the target. Closer than the last
    // one goes, the player takes a shorter swing.
    const [club, far] = clubs
      .map((club) => [club, reach(club, lie.power)] as const)
      .reduce((best, next) =>
        Math.abs(next[1] - toTarget) < Math.abs(best[1] - toTarget) ? next : best,
      );
    const choice = routes.some((other) => target(x, z, other) !== goal);
    return {
      at,
      teed,
      heading: toward(goal[0] - x, goal[1] - z),
      club,
      lie,
      toPin,
      toTarget,
      ...(choice && { route: routes[route].name }),
      full: far,
      share: far / reach(club, 1),
    };
  }

  return {
    strokes: () => strokes,
    holed: () => holed,
    stance,
    // Aim along the next way to the pin, or the one before.
    turn(by: 1 | -1) {
      route = (route + by + routes.length) % routes.length;
      known = undefined;
    },
    // Play a stroke, count it and work out where the next is played from.
    play(strike: Strike): { shot: Shot; result: Result } {
      const { at, heading: aimed, club, lie } = stance(),
        off = launch(strike, club, lie.power);
      // A faster putt breaks less, so each takes the line for its own pace.
      const putt = club === putter,
        line = putt
          ? readPutt(ground, at, pin, { speed: off.speed, heading: aimed }).heading
          : aimed;
      // The game aims, and the player has to swing along that line.
      const heading = line + ((putt ? steer.putt : steer.swing) * strike.aim * Math.PI) / 180;
      const shot = fly(ground, at, off, heading, pin);
      const [x, y, z] = shot.path.subarray(-3);
      strokes++;
      if (shot.holed) {
        holed = true;
        return { shot, result: 'holed' };
      }
      // A ball lost or in water costs a stroke and is played again from the same place.
      const lost = shot.wet ? 'water' : ground.surfaces(x, z)[3] < -findable && 'lost';
      if (lost) {
        strokes++;
        return { shot, result: lost };
      }
      ball = [x, y, z];
      known = undefined;
      return { shot, result: 'lies' };
    },
    restart() {
      strokes = 0;
      holed = false;
      ball = tee;
      known = undefined;
    },
  };
}

export type Round = ReturnType<typeof golfRound>;

const names = ['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', 'Triple bogey'];
export function scoreName(strokes: number, par: number) {
  if (strokes === 1) return 'Hole in one';
  return names[strokes - par + 3] ?? `${strokes - par} over par`;
}
