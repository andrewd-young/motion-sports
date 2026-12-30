import type { Choice } from 'shared/golf/messages';
import * as T from 'three';
import type { golfClub } from './golfClub';
import { ballAt, green, putter, radius, step, type Shot } from './golfFlight';
import type { golfProps } from './golfProps';
import type { Hole } from './holes';
import { golfRound, type Result, type Round } from './golfRound';
import type { Strike } from './golfSwing';
import { golfTrail } from './golfTrail';
import type { Point } from './shapes';

// Radius to draw a ball this far away. A real one vanishes within 20 m, so it
// shrinks more slowly than it should, but still shrinks, to show it going away. It
// stays at least 3 pixels wide.
const drawn = (away: number) => Math.max(radius, 0.0074 * Math.sqrt(away), 0.0012 * away);
// Seconds to take in a shot before moving on, and to walk around to the next.
const pause = 2,
  walk = 1.6;
// Further than this the camera cuts to the next shot instead.
const walkable = 40;
// Seconds the camera takes to close most of the way to a new heading. Short enough to
// feel tied to a held button, and long enough to smooth its steps.
const swivel = 0.07;
// Seconds the camera trails the ball by, once it is up to speed.
const trailing = 1.5;
// Seconds a splash plays before the card says what it cost, and how fast the ball sinks.
const splashing = 1.4,
  sinking = 0.7;

// How big a splash the ball makes, from how fast it goes in. Bigger than life, to be
// seen from where the camera stops.
function plunge({ path }: Shot) {
  const n = path.length;
  const speed =
    Math.hypot(path[n - 3] - path[n - 6], path[n - 2] - path[n - 5], path[n - 1] - path[n - 4]) /
    step;
  return T.MathUtils.clamp(speed / 14, 0.4, 1.7);
}

// The flag comes out for a putt this close to the hole. Further away it shows where
// the hole is.
const flagless = 5;
// How far behind the ball a putt is seen from, and how high.
const puttBack = 3.4,
  puttEye = 1.5;
// A putt is seen straight down the line to the hole, so aiming moves the line and not
// the view. Past this many radians to the side, the view turns too.
const puttSide = 0.25;

// Plays the hole one shot at a time: moves the ball, follows it with the camera,
// then sets up the next shot from where it stopped.
export function golfPlay(
  scene: T.Scene,
  { venue, pin, routes }: Hole,
  { ball, peg, setFlag }: ReturnType<typeof golfProps>,
  club: ReturnType<typeof golfClub>,
  camera: T.PerspectiveCamera,
  focus: T.Vector3,
  // Told when a shot is set up, when it is hit and how it ends.
  changed: (now: 'ready' | 'hit' | Result, round: Round) => void,
  wind?: () => Point,
  // The spray goes about 1.5 m up at size 1.
  splash?: (x: number, z: number, size: number) => void,
) {
  const { x, y, z } = ball.position;
  const round = golfRound(venue, [x, y, z], pin, routes, wind);
  const at = ball.position.clone(),
    rest = new T.Vector3();
  // The camera and the shadows' focus glide between these.
  const from = new T.Vector3(),
    to = new T.Vector3(),
    focusFrom = new T.Vector3(),
    focusTo = new T.Vector3(),
    turnFrom = new T.Quaternion(),
    turnTo = new T.Quaternion(),
    aim = new T.Vector3(),
    start = new T.Vector3(),
    line = new T.Vector3(),
    side = new T.Vector3(),
    toRest = new T.Vector3(),
    facing = new T.Matrix4();
  // A white ball is lost against a bright sky, so its flight leaves a line.
  const trail = golfTrail(scene);
  // Draw the ball after the line, so the line never covers it.
  ball.material.transparent = true;
  ball.renderOrder = 1;
  let shot: Shot | undefined,
    result: Result = 'lies',
    seconds = 0,
    distance = 0,
    rise = 0,
    walked = walk,
    // The heading the camera looks along, which catches up with the player's.
    faced = 0,
    // Whether the camera goes with the player, or stays at a view they chose.
    following = false,
    traced = false,
    onGreen = false,
    flagOut = false;

  function show() {
    const scale = drawn(camera.position.distanceTo(at)) / radius;
    ball.scale.setScalar(scale);
    // Grow upward from the ground, not into it.
    ball.position.copy(at);
    ball.position.y += (scale - 1) * radius;
  }
  // A putt from further away keeps the flag in until the ball gets close.
  function tendFlag() {
    flagOut ||= onGreen && Math.hypot(pin[0] - at.x, pin[1] - at.z) < flagless;
    setFlag(!flagOut);
  }
  // Choose a view from one point at eye height, facing a height above another.
  function face(x: number, z: number, eye: number, tx: number, tz: number, above = 0.8) {
    to.set(x, venue.height(x, z) + eye, z);
    aim.set(tx, venue.height(tx, tz) + above, tz);
    turnTo.setFromRotationMatrix(facing.lookAt(to, aim, camera.up));
    // Keep the sharpest shadows a little way ahead of the player.
    const ahead = Math.min(28, to.distanceTo(aim));
    focusTo.copy(aim).sub(to).setLength(ahead).add(to);
    focusTo.y = venue.height(focusTo.x, focusTo.z);
  }
  function cut() {
    camera.position.copy(to);
    camera.quaternion.copy(turnTo);
    focus.copy(focusTo);
    walked = walk;
  }
  // Stand behind the ball. For a full swing, stand a little to its left and close
  // enough to watch the club.
  function faceBall(heading = round.stance().heading) {
    faced = heading;
    if (round.stance().club === putter) {
      const x = pin[0] - at.x,
        z = pin[1] - at.z,
        toPin = Math.atan2(x, -z),
        off = Math.atan2(Math.sin(heading - toPin), Math.cos(heading - toPin)),
        along = toPin + off - T.MathUtils.clamp(off, -puttSide, puttSide),
        dx = Math.sin(along),
        dz = -Math.cos(along);
      // Look at the ground halfway up the page between the ball and the hole.
      const ahead = 2 / (1 / puttBack + 1 / (puttBack + Math.hypot(x, z))) - puttBack;
      face(
        at.x - puttBack * dx,
        at.z - puttBack * dz,
        puttEye,
        at.x + ahead * dx,
        at.z + ahead * dz,
        0,
      );
      return;
    }
    const dx = Math.sin(heading),
      dz = -Math.cos(heading),
      x = at.x + 0.4 * dz,
      z = at.z - 0.4 * dx;
    face(x - 4.6 * dx, z - 4.6 * dz, 1.7, x, z);
  }
  function holdClub() {
    const { heading, club: held } = round.stance();
    club.stand(at.x, at.z, heading, held);
  }
  function address() {
    const stance = round.stance();
    shot = undefined;
    trail.hide();
    at.set(...stance.at);
    ball.visible = true;
    peg.visible = stance.teed;
    onGreen = stance.lie === green;
    flagOut = false;
    tendFlag();
    holdClub();
    if (following) {
      faceBall();
      from.copy(camera.position);
      turnFrom.copy(camera.quaternion);
      focusFrom.copy(focus);
      walked = 0;
      if (from.distanceTo(to) > walkable) cut();
    }
    changed('ready', round);
  }
  function goToBall() {
    following = true;
    faceBall();
    cut();
  }

  return {
    round,
    ready: () => !shot && walked >= walk,
    // Whether the ball has dropped. The round knows it will as soon as it is hit.
    finished: () => !!shot && result === 'holed' && seconds >= shot.stopped,
    // Aim along another way to the pin.
    turn(by: 1 | -1) {
      if (shot || !round.stance().route) return;
      round.turn(by);
      address();
    },
    // Change the club, swing or direction for the shot waiting to be played.
    aim(choice: Choice) {
      if (shot) return;
      round.aim(choice);
      holdClub();
      if (!following) goToBall();
      // A walk already under way ends at the new heading. Otherwise update() turns.
      else if (walked < walk) faceBall();
      changed('ready', round);
    },
    // Take back the last shot, even one still moving. Returns whether there was one.
    undo() {
      if (!round.undo()) return false;
      address();
      return true;
    },
    // Look from the ball toward the target, if a shot is waiting to be played.
    goToBall() {
      if (!shot) goToBall();
    },
    // Look from somewhere else until the next shot.
    look([x, z]: Point, eye: number, [tx, tz]: Point) {
      following = false;
      face(x, z, eye, tx, tz);
      cut();
    },
    restart() {
      round.restart();
      following = false;
      address();
      goToBall();
    },
    // Play a strike that happened this many seconds ago. The ball starts that far
    // into its flight, so late news of a hit does not hold it back.
    hit(strike: Strike, late: number) {
      if (!following) goToBall();
      const { club } = round.stance();
      ({ shot, result } = round.play(strike));
      // Leave some of the shot to see, even a short putt.
      seconds = Math.min(late, shot.stopped / 2);
      peg.visible = false;
      ballAt(shot, Infinity, rest);
      trail.start(shot);
      // Putts need no line, even one that hops off the edge of the green.
      traced = club.loft > 0;

      // Finish behind the ball on the line of play, further back after a longer
      // shot but close to a splash.
      aim.copy(rest).sub(at).setY(0);
      distance = aim.length();
      line.copy(aim.normalize());
      side.set(line.z, 0, -line.x);
      start.copy(at);
      const back = T.MathUtils.clamp(0.12 * distance, 3.6, shot.wet ? 9 : 13);
      to.copy(rest).addScaledVector(aim, -back);
      to.y = Math.max(venue.height(to.x, to.z), rest.y) + 1.3 + 0.2 * back;
      from.copy(camera.position);
      focusFrom.copy(focus);
      // Climb to about half the height the ball does.
      rise = 0;
      for (let i = 1; i < shot.path.length; i += 3)
        rise = Math.max(rise, 0.5 * (shot.path[i] - Math.max(start.y, rest.y)));
      changed('hit', round);
    },
    // Call once per frame, before drawing.
    update(delta: number) {
      if (shot) {
        const before = seconds,
          // Let a splash play out before saying how the shot ended.
          told = shot.stopped + (shot.wet ? splashing : 0);
        seconds += delta;
        ballAt(shot, seconds, at);
        tendFlag();
        if (shot.wet && before < shot.stopped && seconds >= shot.stopped)
          splash?.(at.x, at.z, plunge(shot));
        if (traced) trail.update(seconds);
        if (following) {
          // Repeat the ball's own progress a little later. A camera that eases along
          // at its own pace falls behind the ball while it is fast, then overtakes it
          // as it slows, which makes the ball seem to speed up in the air.
          ballAt(shot, Math.hypot(seconds, trailing) - trailing, aim);
          const t = distance && aim.sub(start).dot(line) / distance;
          camera.position.lerpVectors(from, to, t);
          const up = 4 * rise * t * (1 - t);
          camera.position.y += up;
          // Stay in line while the ball climbs, to show any curve, then swing out to
          // the left. From straight behind, its drop is only an upright line.
          camera.position.addScaledVector(side, 0.7 * up * t);
          focus.lerpVectors(focusFrom, rest, t);
          // Look between the ball and where it will stop, so both stay in view.
          aim.copy(at).sub(camera.position).normalize();
          toRest.copy(rest).sub(camera.position).normalize();
          aim.add(toRest).add(camera.position);
          turnTo.setFromRotationMatrix(facing.lookAt(camera.position, aim, camera.up));
          camera.quaternion.slerp(turnTo, 1 - Math.exp(-5 * delta));
        }
        // Only now, so the camera stays on the splash.
        if (shot.wet) at.y -= sinking * Math.max(0, seconds - shot.stopped);
        if (before < told && seconds >= told) {
          // It rests in the hole, unless the flagstick is where it would lie.
          ball.visible = result !== 'water' && (result !== 'holed' || flagOut);
          changed(result, round);
        }
        if (result !== 'holed' && seconds >= told + (following ? trailing : 0) + pause) address();
      } else if (walked < walk) {
        walked += delta;
        const t = T.MathUtils.smootherstep(walked, 0, walk);
        camera.position.lerpVectors(from, to, t);
        // Keep clear of any rise in the ground on the way.
        const floor = venue.height(camera.position.x, camera.position.z) + 1;
        camera.position.y = Math.max(camera.position.y, floor);
        camera.quaternion.slerpQuaternions(turnFrom, turnTo, t);
        focus.lerpVectors(focusFrom, focusTo, t);
      } else if (following && faced !== round.stance().heading) {
        // Swing around the ball, the short way.
        const { heading } = round.stance(),
          off = heading - faced,
          left = Math.atan2(Math.sin(off), Math.cos(off)) * Math.exp(-delta / swivel);
        faceBall(Math.abs(left) < 1e-4 ? heading : heading - left);
        cut();
      }
      show();
    },
  };
}
