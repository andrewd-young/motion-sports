import {
  sizes,
  type Action,
  type Choice,
  type Last,
  type Mode,
  type ShotState,
  type State,
} from 'shared/golf/messages';
import type * as T from 'three';
import { breeze } from '../graphics/wind';
import { golfClub } from './golfClub';
import { putter } from './golfFlight';
import { golfHud } from './golfHud';
import { holeMap } from './golfMap';
import { golfPlay } from './golfPlay';
import { golfPuttLine } from './golfPuttLine';
import { golfProps } from './golfProps';
import type { Result } from './golfRound';
import type { Strike } from './golfSwing';
import type { Hole } from './holes';

const modes: readonly Mode[] = ['choose', 'practice', 'swing'];
// Seconds between sending the shot again, in case a message was lost and because the
// wind drifts. A moving ball counts up faster.
const refresh = 1,
  counting = 0.1;

// Metres of line in front of a putt. Enough to show the aim, and not the break.
const aimed = 2;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
// The breeze that sways the trees also moves the ball. Its own map runs the other way
// along z.
function wind() {
  const { x, y } = breeze.uniforms.windVelocity.value;
  return [x, -y] as const;
}

// Runs a hole of golf: joins the player's choices, the club, the ball, the screen and
// the phone.
export function golfGame(
  scene: T.Scene,
  hole: Hole,
  camera: T.PerspectiveCamera,
  focus: T.Vector3,
  send: (state: State) => void,
  splash: (x: number, z: number, size: number) => void,
) {
  const map = holeMap(hole),
    club = golfClub(scene, hole.venue),
    hud = golfHud(),
    puttLine = golfPuttLine(scene, hole.venue.height);
  let mode: Mode = 'choose',
    phase: ShotState['phase'] = 'ready',
    practice: ShotState['practice'],
    last: Last | undefined,
    // What the ball was hit with and from where, until it stops.
    struck: (Pick<Last, 'backswing' | 'curve' | 'putt'> & { from: ShotState['ball'] }) | undefined,
    // Whether anything has changed since it was last shown, and seconds since then.
    stale = true,
    age = 0,
    waiting: Choice | undefined,
    shown: ShotState;

  const props = golfProps(scene, hole);
  const play = golfPlay(scene, hole, props, club, camera, focus, changed, wind, splash);
  const { round } = play;
  hud.map(map);
  hud.again.addEventListener('click', restart);

  function setMode(next: Mode) {
    mode = next;
    club.rest(mode === 'choose');
    stale = true;
  }

  function changed(now: 'ready' | 'hit' | Result) {
    stale = true;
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
    if (!struck) return;
    const { from, ...hit } = struck,
      { x, z } = props.ball.position;
    last = {
      ...hit,
      distance: Math.hypot(x - from[0], z - from[1]),
      toPin: now === 'holed' ? 0 : round.stance().toPin,
      ended:
        { holed: 'Holed', water: 'In the water', lost: 'Lost ball', lies: '' }[now] ||
        round.stance().lie.name,
    };
    struck = undefined;
  }

  function state(): ShotState {
    // The round already knows how a moving ball ends. Do not give it away.
    if (phase === 'moving') {
      const { x, z } = props.ball.position,
        [pinX, pinZ] = hole.pin;
      return {
        ...shown,
        phase,
        mode,
        practice,
        last,
        ball: [x, z],
        toPin: Math.hypot(pinX - x, pinZ - z),
      };
    }
    const strokes = round.strokes();
    if (phase === 'holed') return { ...shown, phase, mode, strokes, toPin: 0, last };
    const stance = round.stance(),
      [x, z] = wind();
    return {
      hole: hole.name,
      par: hole.par,
      strokes,
      phase,
      mode,
      toPin: stance.toPin,
      lie: stance.teed ? 'Tee' : stance.lie.name,
      share: stance.share,
      clubs: stance.bag.map(({ name }) => name),
      club: stance.clubIndex,
      putting: stance.club === putter,
      size: stance.size,
      distances: stance.distances,
      meant: stance.meant,
      turn: stance.turn,
      slope: stance.slope,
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
      const { route, turn, club, at, heading, toPin } = round.stance();
      // A player who has turned may no longer be going that way.
      hud.show(shown, turn ? undefined : route);
      if (club === putter) puttLine.show(at[0], at[2], heading, Math.min(aimed, toPin / 2));
      else puttLine.hide();
    } else {
      hud.show(shown);
      puttLine.hide();
    }
    send({ shot: shown });
  }

  function choose(change: () => void) {
    if (phase !== 'ready') return;
    const { clubIndex, size } = round.stance();
    change();
    const now = round.stance();
    // A practice only says something about the same club and size.
    if (now.clubIndex !== clubIndex || now.size !== size) practice = undefined;
    stale = true;
  }
  // Working out where a shot will land takes milliseconds and a dragged map asks many
  // times a frame, so choices from the phone wait here for the next frame.
  function settle() {
    if (!waiting) return;
    const choice = waiting;
    waiting = undefined;
    choose(() => {
      play.aim(choice);
    });
  }
  function restart() {
    practice = last = undefined;
    setMode('choose');
    play.restart();
  }

  // Filled in again every frame.
  const live = { back: 0, waiting: false, settled: 0, connected: false };

  setMode('choose');
  play.restart();
  show();

  return {
    play,
    club,
    restart,
    setMode,
    // Aim along another way to the pin.
    route(by: 1 | -1) {
      choose(() => {
        play.turn(by);
      });
    },
    // Change the club or the swing by a step, from the keyboard.
    step(what: 'club' | 'size' | 'turn', by: 1 | -1) {
      settle();
      const { bag, clubIndex, size, turn } = round.stance();
      if (what === 'turn') waiting = { turn: turn + by };
      else if (what === 'club')
        waiting = { club: Math.min(bag.length - 1, Math.max(0, clubIndex + by)) };
      else waiting = { size: sizes[sizes.indexOf(size) + by] ?? size };
      settle();
    },
    // A choice made on the phone. It comes from the network, so expect anything.
    act(action: Action) {
      // A place on the map sets everything, so it cannot be mixed with single choices.
      if (action.do !== 'aim' || !action.to !== !waiting?.to) settle();
      switch (action.do) {
        case 'hello':
          send({ map });
          stale = true;
          break;
        case 'aim':
          waiting = { ...waiting, ...action };
          break;
        case 'mode':
          if (modes.includes(action.mode)) setMode(action.mode);
          break;
        case 'redo':
          if (play.undo()) {
            practice = last = undefined;
            setMode('choose');
          }
          break;
        case 'restart':
          restart();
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
      struck = {
        backswing: strike.backswing,
        curve: strike.curve,
        putt: round.stance().club === putter,
        from: shown.ball,
      };
      play.hit(strike, late);
      setMode('choose');
      return true;
    },
    // Call once per frame, after the camera and club have moved.
    frame(delta: number, connected: boolean) {
      settle();
      age += delta;
      if (stale || age > (phase === 'moving' ? counting : refresh)) show();
      live.back = club.back();
      live.waiting = mode !== 'choose' && play.ready() && club.waiting();
      live.settled = club.settled();
      live.connected = connected;
      hud.frame(live);
      puttLine.frame(camera, innerWidth, innerHeight);
    },
  };
}
