import {
  type Action,
  type Choice,
  type CourseState,
  type Last,
  type Mode,
  type Screen,
  type ShotState,
  type State,
  type Stroke,
} from 'shared/golf/messages';
import * as T from 'three';
import { keep, kept } from '../keep';
import type { Party, Player } from '../party';
import { breeze } from '../graphics/wind';
import { golfAimLine } from './golfAimLine';
import { golfClub } from './golfClub';
import { putter } from './golfFlight';
import { golfHud } from './golfHud';
import { holeMap } from './golfMap';
import { golfMarkers } from './golfMarkers';
import type { GolfMatch } from './golfMatch';
import { golfPlay } from './golfPlay';
import { golfProps } from './golfProps';
import { golfRound, type Result, type Round } from './golfRound';
import { wrap, type Strike } from './golfSwing';
import type { Hole } from './holes';
import { spring } from './spring';

const modes: readonly Mode[] = ['choose', 'practice', 'swing'];
// Seconds between sending the shot again, in case a message was lost and because the
// wind drifts. A moving ball counts up faster.
const refresh = 1,
  counting = 0.1;

// Metres of line in front of a putt: enough to show the aim, and not the break. Other
// shots show the whole way.
const aimed = 2;

const endings: Record<Exclude<Result, 'lies'>, string> = {
  holed: 'Holed',
  water: 'In the water',
  hazard: 'In the penalty area',
  out: 'Out of bounds',
};

// The breeze that sways the trees also moves the ball. Its own map runs the other way
// along z.
function wind() {
  const { x, y } = breeze.uniforms.windVelocity.value;
  return [x, -y] as const;
}

// Runs a hole of golf: joins the players' choices, the club, the balls, the screen and
// the phones.
export function golfGame(
  scene: T.Scene,
  hole: Hole,
  camera: T.PerspectiveCamera,
  focus: T.Vector3,
  party: Party,
  match: GolfMatch,
  on: {
    // For one phone, or for all.
    send: (state: State, slot?: number) => void;
    splash: (x: number, z: number, size: number) => void;
    // Something everyone is told has changed.
    changed: () => void;
    // A turn is over.
    advance: () => void;
  },
) {
  const map = holeMap(hole),
    club = golfClub(scene, hole.venue),
    hud = golfHud(!hole.number),
    aimLine = golfAimLine(scene, hole.venue);
  let mode: Mode = 'choose',
    phase: ShotState['phase'] = 'ready',
    practice: ShotState['practice'],
    last: Last | undefined,
    // What the ball was hit with and from where, until it stops.
    struck: { stroke: Stroke; from: ShotState['ball'] } | undefined,
    // Whether anything has changed since it was last shown, and seconds since then.
    stale = true,
    age = 0,
    waiting: Choice | undefined,
    shown: ShotState,
    // Whose shot it is, and their round.
    who: Player | undefined,
    round: Round,
    // The line from the ball for the shot in hand, and the heading it was last laid at.
    line: { x: number; z: number; length: number; mark?: number } | undefined,
    laid = NaN,
    // Whether a swing would have to wait, as last shown.
    waited = false,
    // Carried from hole to hole.
    slopes = kept('slopes') === true;

  const props = golfProps(scene, hole);
  const play = golfPlay(scene, hole, props, club, camera, focus, changed, on.splash),
    markers = golfMarkers(camera);
  const { venue, pin, routes, hazard, bounds, drop } = hole;
  const start = (from?: Parameters<typeof golfRound>[8]) =>
    golfRound(venue, props.tee, pin, routes, wind, hazard, bounds, drop, from);
  // Something to look at before anyone plays.
  const idle = start(),
    rounds = new Map<string, Round>();
  hud.map(map);

  type Entry = NonNullable<ReturnType<GolfMatch['turn']>>;
  function roundOf({ id, strokes, ball, done }: Entry) {
    let round = rounds.get(id);
    if (!round) {
      round = start(ball && { strokes, ball, holed: done === 'holed' });
      rounds.set(id, round);
    }
    return round;
  }
  // Set up this player's next shot, among the balls of the others.
  function take(entry?: Entry) {
    const player = party.get(entry?.id);
    // Someone going on alone may have chosen their next shot while the last was on show.
    if (player !== who) {
      practice = last = undefined;
      setMode('choose');
      // Quiet for the next to play.
      if (phase === 'holed') play.hush();
    }
    struck = undefined;
    who = player;
    round = entry ? roundOf(entry) : idle;
    club.hand(!!who?.left);
    stale = true;
    const lying = match.match.entries.flatMap((other) => {
      const number = party.get(other.id)?.number;
      if (other === entry || !other.strokes || other.done || !number) return [];
      return [{ number, at: roundOf(other).progress().ball }];
    });
    play.take(round, who?.number ?? 1, lying);
    markers.set(lying);
    hud.others(lying);
  }
  function setMode(next: Mode) {
    mode = next;
    club.rest(mode === 'choose');
    stale = true;
  }

  // Whether a swing would not count yet.
  const holding = () => mode !== 'choose' && (club.waiting() || !play.ready());

  function changed(now: 'ready' | 'hit' | 'over' | Result) {
    stale = true;
    if (now === 'over') {
      // Alone, the scorecard stays until they choose.
      if (phase !== 'holed' || match.group()) on.advance();
      return;
    }
    if (now === 'ready') {
      phase = 'ready';
      return;
    }
    if (now === 'hit') {
      phase = 'moving';
      practice = last = undefined;
      return;
    }
    phase = now === 'holed' ? 'holed' : 'stopped';
    const { at, lie, toPin } = round.stance();
    if (who) match.played(who.id, round.progress(), now === 'holed' ? 0 : toPin);
    on.changed();
    if (!struck) return;
    const { from, stroke } = struck,
      { x, z } = play.ball();
    last = {
      ...stroke,
      distance: Math.hypot(x - from[0], z - from[1]),
      toPin: now === 'holed' ? 0 : toPin,
      ended: now === 'lies' ? lie.name : endings[now],
      // A ball played again has not moved.
      ...(now !== 'lies' &&
        now !== 'holed' && {
          penalty: {
            at: [x, z],
            next:
              at[0] === from[0] && at[2] === from[1]
                ? 'again'
                : at[0] === hole.drop?.at[0] && at[2] === hole.drop.at[1]
                  ? 'zone'
                  : 'drop',
          },
        }),
    };
    struck = undefined;
  }

  // The score so far of someone playing the course alone.
  function total(): ShotState['round'] {
    const [row] = match.standings();
    if (match.match.order.length < 2 || !row) return;
    const { holes, strokes, over } = row;
    return { holes, strokes, par: strokes - over, done: match.last() };
  }

  function course(): CourseState {
    const numbered = (id?: string) => party.get(id)?.number,
      { nine, hitter } = match.match;
    return {
      nine,
      hole: { number: hole.number, name: hole.name, par: hole.par },
      scores: match.standings().flatMap(({ id, strokes, over, holes, now, done }) => {
        const number = numbered(id);
        return number ? [{ number, strokes, over, holes, now, done }] : [];
      }),
      redo: canRedo(hitter) ? numbered(hitter) : undefined,
    };
  }
  // Until the next player taps Play shot.
  const canRedo = (id?: string) =>
    match.match.stage === 'play' &&
    (id === who?.id || (id === match.match.hitter && phase === 'ready' && mode !== 'swing'));

  function state(): ShotState {
    // The round already knows how a moving ball ends. Do not give it away.
    if (phase === 'moving') {
      const { x, z } = play.ball(),
        [pinX, pinZ] = hole.pin;
      return {
        ...shown,
        phase,
        mode,
        waiting: false,
        practice,
        stroke: struck?.stroke,
        last,
        ball: [x, z],
        toPin: Math.hypot(pinX - x, pinZ - z),
      };
    }
    const strokes = round.strokes();
    if (phase === 'holed')
      return {
        ...shown,
        phase,
        mode,
        waiting: false,
        strokes,
        toPin: 0,
        last,
        round: total(),
      };
    const stance = round.stance(),
      [x, z] = wind();
    return {
      hole: hole.name,
      par: hole.par,
      strokes,
      phase,
      mode,
      waiting: holding(),
      toPin: stance.toPin,
      lie: stance.teed ? 'Tee' : stance.lie.name,
      share: stance.share,
      clubs: stance.bag.map(({ name }) => name),
      club: stance.clubIndex,
      putting: stance.club === putter,
      goal: stance.plays,
      distances: stance.distances,
      meant: stance.meant,
      turn: stance.turn,
      slope: stance.slope,
      slopes,
      ball: [stance.at[0], stance.at[2]],
      target: stance.target,
      wind: { speed: Math.hypot(x, z), toward: wrap(Math.atan2(x, -z) - stance.heading) },
      practice,
      last,
    };
  }

  function show() {
    stale = false;
    age = 0;
    shown = state();
    // Ask about the next shot only once the ball is still. Reading a putt takes long
    // enough to drop frames.
    if (phase === 'ready') {
      const { route, turn, club, at, heading, target, toPin } = round.stance(),
        [x, , z] = at;
      // A player who has turned may no longer be going that way.
      hud.show(shown, player(), turn ? undefined : route);
      line =
        club === putter
          ? { x, z, length: Math.min(aimed, toPin / 2) }
          : {
              x,
              z,
              length: Math.hypot(target[0] - x, target[1] - z),
              // A slope can carry the ball to one side of the way it is aimed.
              mark: wrap(Math.atan2(target[0] - x, z - target[1]) - heading),
            };
      laid = NaN;
    } else {
      hud.show(shown, player());
      line = undefined;
      aimLine.hide();
    }
    if (who?.connected) on.send({ shot: shown }, who.slot);
  }
  // Who to name beside the shot, when there is more than one.
  const player = () => (match.group() ? who : undefined);

  function choose(change: () => void) {
    if (phase !== 'ready') return;
    const { clubIndex, plays } = round.stance();
    change();
    const now = round.stance();
    // A practice only says something about the same club and distance.
    if (now.clubIndex !== clubIndex || now.plays !== plays) practice = undefined;
    stale = true;
  }
  // Working out where a shot will land takes milliseconds and a dragged map asks many
  // times a frame, so choices from the phone wait here for the next frame.
  function settle() {
    if (!waiting) return;
    const choice = waiting;
    waiting = undefined;
    // The round is already on the next shot, though the last is still on show.
    if (phase === 'stopped') {
      round.aim(choice);
      stale = true;
      return;
    }
    choose(() => {
      play.aim(choice);
    });
  }
  // A new round, or this hole again. Everyone is back on the tee.
  function clear() {
    rounds.clear();
    play.hush();
    who = last = undefined;
  }
  function redo({ id }: Player) {
    const round = rounds.get(id);
    if (!canRedo(id) || !round?.undo()) return;
    play.hush();
    practice = last = undefined;
    setMode('choose');
    match.undo(id, round.progress(), round.stance().toPin);
    take(match.turn());
    on.changed();
  }
  // The club is drawn where the phone is likely to be, which jumps about when it turns
  // back at the top or readings come late. The gauge can lag a little, so it is steadied.
  const steady = spring(18);
  // Filled in again every frame.
  const live = {
    back: 0,
    pace: 0,
    waiting: false,
    settled: 0,
    connected: false,
    touring: false,
    resting: false,
    screen: undefined as Screen | undefined,
  };

  take();
  show();

  return {
    play,
    club,
    take,
    clear,
    course,
    phase: () => phase,
    round: () => round,
    // Send one phone everything about the hole, or all of them.
    hello(slot?: number) {
      on.send({ map }, slot);
      stale = true;
    },
    // Show this again, as when a player has come back.
    refresh() {
      stale = true;
    },
    setMode,
    // What is on the screen that the board should keep clear of, or give time to read.
    showing: () => ({
      swing: phase === 'moving' || (phase === 'ready' && mode !== 'choose'),
      between: match.group() && (phase === 'holed' || (phase === 'stopped' && !last?.penalty)),
    }),
    // Let a swing count, as practice if that is what was chosen.
    swing() {
      if (mode === 'choose') setMode('swing');
    },
    // Aim along another way to the pin.
    route(by: 1 | -1) {
      choose(() => {
        play.turn(by);
      });
    },
    // Change the club or the direction by a step, from the keyboard.
    step(what: 'club' | 'turn', by: 1 | -1) {
      settle();
      const { bag, clubIndex, turn } = round.stance();
      if (what === 'turn') waiting = { turn: turn + by };
      else waiting = { club: Math.min(bag.length - 1, Math.max(0, clubIndex + by)) };
      settle();
    },
    // A choice made on a player's phone. It comes from the network, so expect anything.
    act(action: Action, from: Player) {
      if (action.do === 'redo') redo(from);
      if (from !== who) return;
      // A place on the map sets everything, so it cannot be mixed with single choices.
      if (action.do !== 'aim' || !action.to !== !waiting?.to) settle();
      switch (action.do) {
        case 'showing':
          live.screen = action.screen as Screen;
          break;
        case 'aim':
          waiting = { ...waiting, ...action };
          break;
        case 'mode':
          if (modes.includes(action.mode)) {
            setMode(action.mode);
            on.changed();
          }
          break;
        case 'slopes':
          slopes = action.on === true;
          keep('slopes', slopes);
          stale = true;
          break;
      }
    },
    // The club met the ball this many seconds ago. Returns whether it counted.
    strike(strike: Strike, late: number) {
      settle();
      if (!play.ready()) return false;
      stale = true;
      if (mode === 'practice') {
        practice = round.practice(strike);
        // Measure one swing at a time, not the waggles after it.
        club.wait();
        return true;
      }
      const { backswing, speed, expected } = round.practice(strike),
        stroke = {
          backswing,
          speed,
          expected,
          curve: strike.curve,
          putt: round.stance().club === putter,
          ...(who?.left && { left: true }),
        };
      struck = { stroke, from: shown.ball };
      play.hit(strike, late);
      setMode('choose');
      return true;
    },
    // Call once per frame, after the camera and club have moved.
    frame(delta: number) {
      settle();
      age += delta;
      const connected = !!who?.connected,
        resting = play.touring() || match.match.stage !== 'play';
      live.waiting = holding();
      if (live.waiting !== waited) {
        waited = live.waiting;
        stale = true;
      }
      if (stale || age > (phase === 'moving' ? counting : refresh)) show();
      steady.off = live.back - club.back();
      steady.step(delta);
      live.back = Math.max(0, club.back() + steady.off);
      if (shown.putting && phase === 'ready') live.pace = club.speed() / round.stance().full;
      live.settled = club.settled();
      live.connected = connected;
      if (!connected) live.screen = undefined;
      live.touring = play.touring();
      live.resting = resting;
      hud.frame(live);
      markers.frame(!resting, innerWidth, innerHeight);
      // Stays up while the putt rolls, to show what the slope did.
      const reading = slopes && shown.putting && phase !== 'holed' ? 1 : 0;
      hole.slopeView.value += T.MathUtils.clamp(
        reading - hole.slopeView.value,
        -4 * delta,
        4 * delta,
      );
      if (resting) {
        // Laid again afterward.
        aimLine.hide();
        laid = NaN;
        return;
      }
      const faced = play.faced();
      if (line && faced !== laid) {
        laid = faced;
        aimLine.show(line.x, line.z, faced, line.length, line.mark);
      }
      aimLine.frame(camera, innerWidth, innerHeight);
    },
  };
}
