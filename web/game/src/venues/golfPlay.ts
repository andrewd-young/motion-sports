import type { Choice } from 'shared/golf/messages';
import * as T from 'three';
import { flyover } from '../graphics/flyover';
import type { golfClub } from './golfClub';
import { ballAt, green, putter, radius, step, type Shot } from './golfFlight';
import { golfGallery } from './golfGallery';
import { golfImpacts } from './golfImpacts';
import type { golfProps } from './golfProps';
import type { Hole } from './holes';
import type { Progress, Result, Round } from './golfRound';
import { wrap, type Strike } from './golfSwing';
import { golfTour } from './golfTour';
import { flightTrail } from '../graphics/trail';
import { spring } from './spring';
import type { Point } from './shapes';

// Radius to draw a ball this far away. A real one vanishes within 20 m, so it
// shrinks more slowly than it should, but still shrinks, to show it going away. It
// stays about four pixels wide at 720p, just wider than the tracer.
const drawn = (away: number) => Math.max(radius, 0.0074 * Math.sqrt(away), 0.0023 * away);
// Seconds to take in a shot before moving on, and to walk around to the next.
const pause = 2,
  walk = 1.6;
// Longer with others playing, who have the scores to read, or a score to cheer.
const groupPause = 3.5;
// Further than this the camera cuts to the next shot instead.
const walkable = 40;
// How firmly the view is pulled around to a new heading, which hides the steps the turns
// arrive in.
const pull = 14;
// Seconds the camera trails the ball by, once it is up to speed.
const trailing = 1.5;
// Before that it stays with the player and only turns to watch, as on television: for
// this share of the way to the landing, up to this many seconds. Then it makes up the
// ground, to be there when the ball comes down.
const watching = 0.4,
  longest = 2.5;
// How far off the middle of the page the ball in flight may be, as a share of its height.
const keepBall = 0.4;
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

// A ricochet may travel past its resting place and come back, even to the tee.
// Pace the camera by the horizontal distance travelled along the whole path.
function ricochetProgress({ path }: Shot) {
  const length = new Float32Array(path.length / 3);
  for (let i = 1; i < length.length; i++) {
    const j = i * 3;
    length[i] = length[i - 1] + Math.hypot(path[j] - path[j - 3], path[j + 2] - path[j - 1]);
  }
  const last = length.length - 1;
  return (seconds: number) => {
    const at = Math.min(seconds / step, last);
    const i = Math.floor(at);
    return (
      length[last] &&
      T.MathUtils.lerp(length[i], length[Math.min(i + 1, last)], at - i) / length[last]
    );
  };
}

// The flag comes out for a putt this close to the hole. Further away it shows where
// the hole is.
const flagless = 5;
// How far behind the ball a putt is seen from, and how high.
const puttBack = 3.4,
  puttEye = 1.5;
// The same for any other shot. High enough to see the ground the ball will cross.
const swingBack = 4.8,
  swingEye = 2,
  // Rise no higher than this to see a target below, and only for one that is further down
  // than this for each metre away.
  tallest = 3.4,
  ledge = 0.15;
// Never less than this above the ball, however far the ground drops away behind it, or the
// view would look up into the bank.
const overBall = 1.3;
// Where the ground climbs behind the ball the camera may come this close to it, to look down
// less steeply.
const lowEye = 1;
// Radians below and above the middle of the page that the ball and the target may be. The
// view tips up to show a target that is higher than that, as long as the ball stays in.
const ballLow = 0.3,
  targetHigh = 0.32;
// A putt is seen straight down the line to the hole, so aiming moves the line and not
// the view. Past this many radians to the side, the view turns too.
const puttSide = 0.25;

// Metres from the hole that a missed putt is a near miss, and another shot is superb.
const nearMiss = 1,
  superb = 4;

// Another player's ball, by their number.
export interface Lying {
  number: number;
  at: Progress['ball'];
}

// Plays the hole one shot at a time: moves the ball, follows it with the camera,
// then sets up the next shot from where it stopped.
export function golfPlay(
  scene: T.Scene,
  hole: Hole,
  { ball: ballOf, balls, peg, setFlag, tee }: ReturnType<typeof golfProps>,
  club: ReturnType<typeof golfClub>,
  camera: T.PerspectiveCamera,
  focus: T.Vector3,
  // Told when a shot is set up, when it is hit, how it ends, and once there has been time to
  // take that in. Then `take` sets up the next.
  changed: (now: 'ready' | 'hit' | Result | 'over') => void,
  // The spray goes about 1.5 m up at size 1.
  splash?: (x: number, z: number, size: number) => void,
) {
  const { venue, pin } = hole;
  const at = new T.Vector3(...tee),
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
  const turning = spring(pull);
  const tour = flyover(camera, focus, venue, golfTour(hole)),
    cuts = [to, tour.next],
    nowhere: T.Vector3[] = [];
  // A white ball is lost against a bright sky, so it leaves a line.
  const trail = flightTrail(scene, step, radius);
  const impacts = golfImpacts(scene, venue);
  const gallery = golfGallery(scene, hole);
  let round: Round,
    // The ball being played, and where the others lie.
    ball = ballOf(1),
    others: readonly Lying[] = [];
  let shot: Shot | undefined,
    progress: ((seconds: number) => number) | undefined,
    result: Result = 'lies',
    seconds = 0,
    distance = 0,
    rise = 0,
    // Seconds into the shot the camera sets off, and has caught up.
    leaves = 0,
    arrives = 0,
    walked = walk,
    // The heading the camera and club face, which catches up with the player's.
    faced = 0,
    // Whether the camera goes with the player, or stays at a view they chose.
    following = false,
    // Whether the camera is showing off the hole by itself.
    touring = false,
    onGreen = false,
    flagOut = false;

  function show() {
    const scale = drawn(camera.position.distanceTo(at)) / radius;
    ball.scale.setScalar(scale);
    // Grow upward from the ground, not into it.
    ball.position.copy(at);
    ball.position.y += (scale - 1) * radius;
    for (const { number, at } of others) {
      const other = ballOf(number),
        scale = drawn(camera.position.distanceTo(other.position.set(...at))) / radius;
      other.scale.setScalar(scale);
      other.position.y += (scale - 1) * radius;
    }
  }
  // A putt from further away keeps the flag in until the ball gets close.
  function tendFlag() {
    flagOut ||= onGreen && Math.hypot(pin[0] - at.x, pin[1] - at.z) < flagless;
    setFlag(!flagOut);
  }
  // Choose a view from one point at eye height, facing a height above another.
  function face(
    x: number,
    z: number,
    eye: number,
    tx: number,
    tz: number,
    above = 0.8,
    lowest = -Infinity,
  ) {
    to.set(x, Math.max(venue.height(x, z) + eye, lowest), z);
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
  function clearGround() {
    const floor = venue.height(camera.position.x, camera.position.z) + 1;
    camera.position.y = Math.max(camera.position.y, floor);
  }
  // Walk on toward the next shot.
  function stroll(delta: number) {
    walked += delta;
    const t = T.MathUtils.smootherstep(walked, 0, walk);
    camera.position.lerpVectors(from, to, t);
    clearGround();
    camera.quaternion.slerpQuaternions(turnFrom, turnTo, t);
    focus.lerpVectors(focusFrom, focusTo, t);
  }
  // Eye height to see over the edge of a ledge to a target far below, and the ground in
  // front of it. Nearly always the usual.
  function eyeOver(x: number, z: number, dx: number, dz: number) {
    const { target } = round.stance(),
      stood = venue.height(x, z),
      toTarget = Math.hypot(target[0] - x, target[1] - z);
    let eye = swingEye;
    if (venue.height(...target) - stood > -ledge * toTarget) return eye;
    const away = 0.7 * toTarget,
      low = venue.height(x + away * dx, z + away * dz) - stood;
    for (let d = swingBack; d < Math.min(swingBack + 15, away); d++) {
      const ground = venue.height(x + d * dx, z + d * dz) - stood + 0.15,
        t = d / away;
      eye = Math.max(eye, (ground - t * low) / (1 - t));
    }
    return Math.min(eye, tallest);
  }
  // Stand right behind the ball, close enough to watch the club, so that straight up the
  // page is the way the shot goes.
  function faceBall() {
    const lowest = at.y + overBall;
    if (round.stance().club === putter) {
      const x = pin[0] - at.x,
        z = pin[1] - at.z,
        toPin = Math.atan2(x, -z),
        off = wrap(faced - toPin),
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
        lowest,
      );
      return;
    }
    const dx = Math.sin(faced),
      dz = -Math.cos(faced);
    const x = at.x - swingBack * dx,
      z = at.z - swingBack * dz,
      ground = venue.height(x, z),
      eye = Math.max(lowEye, Math.min(eyeOver(x, z, dx, dz), at.y + tallest - ground)),
      up = Math.max(ground + eye, lowest) - at.y;
    const { target } = round.stance();
    const toTarget = Math.atan2(
      venue.height(...target) + 1 - at.y - up,
      swingBack + Math.hypot(target[0] - at.x, target[1] - at.z),
    );
    // Tip up by some of the rise, to keep both the ball and the target in view.
    const usual = Math.atan2(0.8 + 0.6 * Math.max(0, eye - swingEye) - up, swingBack),
      highest = Math.atan2(-up, swingBack) + ballLow,
      pitch = Math.max(usual, Math.min(toTarget - targetHigh, highest));
    face(x, z, eye, at.x, at.z, up + swingBack * Math.tan(pitch), lowest);
  }
  function holdClub() {
    club.stand(at.x, at.z, faced, round.stance().club);
  }
  function faceTarget() {
    faced = round.stance().heading;
    turning.off = turning.speed = 0;
    gallery?.wait(
      at.x,
      at.z,
      faced,
      others.map(({ at: [x, , z] }) => [x, z]),
    );
  }
  // Bring the view and the club around the ball to the player's heading, the short way.
  function swivel(delta: number) {
    const { heading } = round.stance();
    if (faced === heading) return;
    turning.off = wrap(faced - heading);
    turning.step(delta);
    if (Math.abs(turning.off) < 1e-4 && Math.abs(turning.speed) < 1e-3) faceTarget();
    else faced = heading + turning.off;
    club.face(faced);
    if (!following) return;
    faceBall();
    // A walk already under way ends at the new heading.
    if (walked >= walk) cut();
  }
  // Cheer a shot that ends well, and feel for one that only just misses.
  function react() {
    const toPin = Math.hypot(pin[0] - at.x, pin[1] - at.z);
    if (result === 'holed') gallery?.celebrate(round.strokes() <= hole.par ? 0.8 : 0.6);
    else if (result !== 'lies') gallery?.sigh();
    else if (onGreen) {
      if (toPin < nearMiss) gallery?.sigh();
    } else if (round.stance().lie === green) gallery?.cheer(toPin < superb ? 0.9 : 0.5);
  }
  function address() {
    const stance = round.stance();
    shot = undefined;
    trail.hide();
    impacts.hide();
    at.set(...stance.at);
    ball.visible = true;
    peg.visible = stance.teed;
    onGreen = stance.lie === green;
    flagOut = false;
    tendFlag();
    faceTarget();
    holdClub();
    if (following) {
      faceBall();
      from.copy(camera.position);
      turnFrom.copy(camera.quaternion);
      focusFrom.copy(focus);
      walked = 0;
      if (from.distanceTo(to) > walkable) cut();
    }
    changed('ready');
  }
  function goToBall() {
    following = true;
    touring = false;
    faceTarget();
    club.face(faced);
    faceBall();
    cut();
  }

  return {
    // Play a round from where it has got to, with this player's ball, among the others'.
    take(next: Round, number: number, lying: readonly Lying[]) {
      round = next;
      others = lying;
      for (const each of balls.values()) each.visible = false;
      ball = ballOf(number);
      for (const { number } of others) ballOf(number).visible = true;
      address();
    },
    // Whatever the fans were cheering no longer counts.
    hush: () => gallery?.hush(),
    // Where the ball is.
    ball: () => at,
    ready: () => !shot && walked >= walk,
    // The heading the view and the club have reached.
    faced: () => faced,
    // Whether the ball has dropped. The round knows it will as soon as it is hit.
    finished: () => !!shot && result === 'holed' && seconds >= shot.stopped,
    // Aim along another way to the pin.
    turn(by: 1 | -1) {
      if (shot || !round.stance().route) return;
      round.turn(by);
      address();
    },
    // Change the club, distance or direction for the shot waiting to be played.
    aim(choice: Choice) {
      if (shot) return;
      round.aim(choice);
      // Otherwise update() turns.
      if (!following) goToBall();
      holdClub();
      changed('ready');
    },
    // Look from the ball toward the target, if a shot is waiting to be played.
    goToBall() {
      if (!shot) goToBall();
    },
    // Look from somewhere else until the next shot.
    look([x, z]: Point, eye: number, [tx, tz]: Point, above?: number) {
      following = touring = false;
      face(x, z, eye, tx, tz, above);
      cut();
    },
    // Show off the hole until the next shot.
    tour() {
      following = false;
      touring = true;
      walked = walk;
      tour.start();
    },
    touring: () => touring,
    // Where the camera may cut to next: another view of the hole, or back to the ball.
    next: () => (touring ? cuts : nowhere),
    // Play a strike that happened this many seconds ago. The ball starts that far
    // into its flight, so late news of a hit does not hold it back.
    hit(strike: Strike, late: number) {
      if (!following) goToBall();
      ({ shot, result } = round.play(strike));
      // Leave some of the shot to see, even a short putt.
      seconds = Math.min(late, shot.stopped / 2);
      peg.visible = false;
      ballAt(shot, Infinity, rest);
      trail.start(shot);
      impacts.start(shot);
      progress = shot.struckTree === undefined ? undefined : ricochetProgress(shot);

      // Finish behind the ball on the line of play, further back after a longer
      // shot but close to a splash.
      aim.copy(rest).sub(at).setY(0);
      distance = aim.length();
      line.copy(aim.normalize());
      // Back away if the ball comes back past the player, keeping it in front.
      if (progress && line.dot(aim.set(Math.sin(faced), 0, -Math.cos(faced))) <= 0) line.copy(aim);
      side.set(line.z, 0, -line.x);
      start.copy(at);
      const back = T.MathUtils.clamp(0.12 * distance, 3.6, shot.wet ? 9 : 13);
      // If the ball drops behind a trunk, watch the descent from the open
      // side. Pick it once, so the camera never switches sides mid-flight.
      let blocked = false;
      if (progress) {
        let closest = 5;
        for (const tree of venue.trees) {
          const x = tree.x - rest.x,
            z = tree.z - rest.z;
          const behind = -x * line.x - z * line.z;
          if (behind < 0 || behind > 2 * back) continue;
          const offset = x * side.x + z * side.z;
          if (Math.abs(offset) >= closest) continue;
          closest = Math.abs(offset);
          blocked = true;
          if (offset > 0) side.negate();
        }
      }
      to.copy(rest).addScaledVector(line, blocked ? -0.8 * back : -back);
      if (blocked) to.addScaledVector(side, 0.6 * back);
      to.y = Math.max(venue.height(to.x, to.z), rest.y) + 1.3 + 0.2 * back;
      gallery?.hit(shot, [to.x, to.z]);
      from.copy(camera.position);
      focusFrom.copy(focus);
      // A shot that mostly rolls has longer.
      arrives = Math.max(shot.landed, shot.stopped / 2);
      leaves = Math.min(longest, watching * arrives);
      // Climb to about half the height the ball does.
      rise = 0;
      for (let i = 1; i < shot.path.length; i += 3)
        rise = Math.max(rise, 0.5 * (shot.path[i] - Math.max(start.y, rest.y)));
      // Down a drop, fall as the ball does, slowly at first, rather than in a straight line.
      rise += 0.25 * Math.max(0, start.y - rest.y);
      changed('hit');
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
        impacts.update(shot, seconds);
        if (following) {
          // Repeat the ball's own progress a little later. A camera that eases along
          // at its own pace falls behind the ball while it is fast, then overtakes it
          // as it slows, which makes the ball seem to speed up in the air.
          const caught = T.MathUtils.smoothstep(seconds, leaves, arrives);
          const behind = caught * (Math.hypot(seconds, trailing) - trailing);
          const t = progress
            ? progress(behind)
            : distance && ballAt(shot, behind, aim).sub(start).dot(line) / distance;
          camera.position.lerpVectors(from, to, t);
          const up = 4 * rise * t * (1 - t);
          camera.position.y += up;
          // Stay in line while the ball climbs, to show any curve, then swing out to
          // the left. From straight behind, its drop is only an upright line.
          camera.position.addScaledVector(side, 0.7 * up * t);
          if (progress) clearGround();
          focus.lerpVectors(focusFrom, rest, t);
          // Look between the ball and where it will stop, so both stay in view. When they
          // are too far apart for that, as in a long drop, keep the ball.
          aim.copy(at).sub(camera.position).normalize();
          toRest.copy(rest).sub(camera.position).normalize();
          const apart = aim.angleTo(toRest),
            lean = Math.min(apart / 2, keepBall * T.MathUtils.degToRad(camera.fov));
          if (apart > 0.001)
            aim.multiplyScalar(Math.sin(apart - lean)).addScaledVector(toRest, Math.sin(lean));
          aim.add(camera.position);
          turnTo.setFromRotationMatrix(facing.lookAt(camera.position, aim, camera.up));
          camera.quaternion.slerp(turnTo, 1 - Math.exp(-5 * delta));
        }
        // Only now, so the camera stays on the splash.
        if (shot.wet) at.y -= sinking * Math.max(0, seconds - shot.stopped);
        if (before < told && seconds >= told) {
          // It rests in the hole, unless the flagstick is where it would lie.
          ball.visible = !shot.wet && (result !== 'holed' || flagOut);
          react();
          changed(result);
        }
        const over =
          told +
          (following ? trailing : 0) +
          (others.length || result === 'holed' ? groupPause : pause);
        if (before < over && seconds >= over) changed('over');
      } else {
        swivel(delta);
        if (walked < walk) stroll(delta);
      }
      if (touring) tour.frame(delta);
      show();
      gallery?.update(delta, at);
      if (shot) trail.update(seconds, ball.position, ball.scale.x * radius);
    },
  };
}
