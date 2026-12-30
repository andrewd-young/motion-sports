import * as T from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { golf, pin } from './golf';
import { ballAt, fly, launch, radius, step, type Shot } from './golfFlight';
import type { golfProps } from './golfProps';
import type { Strike } from './golfSwing';

// Half the width of the smallest ball drawn, as a share of its distance. About
// 3 pixels, so a ball 150 m away can still be seen.
const smallest = 0.0026;

// Plays one shot at a time from the tee: moves the ball, follows it with the
// camera and reports how far from the pin it stops.
export function golfPlay(
  scene: T.Scene,
  { ball, peg }: ReturnType<typeof golfProps>,
  camera: T.PerspectiveCamera,
  stopped: (toPin: number) => void,
) {
  const teed = ball.position.clone(),
    at = teed.clone(),
    rest = new T.Vector3();
  // The camera glides between these while the shadows' focus moves to the ball.
  const from = new T.Vector3(),
    to = new T.Vector3(),
    focusFrom = new T.Vector3(),
    aim = new T.Vector3(),
    toRest = new T.Vector3(),
    facing = new T.Matrix4(),
    turn = new T.Quaternion();
  // A white ball is lost against a bright sky, so its flight leaves a line.
  const trail = new Line2(new LineGeometry(), new LineMaterial({ color: 0xff4a12, linewidth: 3 }));
  trail.visible = false;
  scene.add(trail);
  let shot: Shot | undefined,
    seconds = 0,
    glide = 0,
    rise = 0,
    following = false;

  function show() {
    const scale = Math.max(1, (smallest * camera.position.distanceTo(at)) / radius);
    ball.scale.setScalar(scale);
    // Grow upward from the ground, not into it.
    ball.position.copy(at);
    ball.position.y += (scale - 1) * radius;
  }

  return {
    // Whether the ball is on the tee, and whether it has stopped after a shot.
    ready: () => !shot,
    finished: () => !!shot && seconds >= shot.stopped,
    // Hit the ball from the tee. The camera leaves from wherever it is now.
    hit(strike: Strike, focus: T.Vector3) {
      const off = launch(strike);
      shot = fly(golf, [teed.x, teed.y, teed.z], off);
      seconds = 0;
      peg.visible = false;
      ballAt(shot, Infinity, rest);
      const { landed, path } = shot;
      trail.geometry.dispose();
      trail.geometry = new LineGeometry();
      trail.geometry.setPositions(path.subarray(0, 3 * Math.max(2, Math.round(landed / step))));
      trail.geometry.instanceCount = 0;
      // Putts stay on the ground and need no line.
      trail.visible = off.loft > 0;

      // Finish behind the ball on the line of play, further back after a longer
      // shot. The glide outlasts the flight so the camera never passes the ball.
      aim.copy(rest).sub(teed).setY(0);
      const distance = aim.length();
      aim.normalize();
      const back = T.MathUtils.clamp(0.12 * distance, 3.6, 13);
      to.copy(rest).addScaledVector(aim, -back);
      to.y = Math.max(golf.height(to.x, to.z), rest.y) + 1.3 + 0.2 * back;
      from.copy(camera.position);
      focusFrom.copy(focus);
      glide = Math.max(3, 1.5 * landed);
      rise = 0.03 * distance;
      following = true;
    },
    reset() {
      shot = undefined;
      following = false;
      peg.visible = true;
      trail.visible = false;
      at.copy(teed);
    },
    // Leave the camera where it is for the rest of this shot.
    unfollow() {
      following = false;
    },
    // Call once per frame, before drawing.
    update(delta: number, focus: T.Vector3) {
      if (shot) {
        const moving = seconds < shot.stopped;
        seconds += delta;
        ballAt(shot, seconds, at);
        trail.geometry.instanceCount = Math.floor(Math.min(seconds, shot.landed) / step);
        if (following) {
          const t = T.MathUtils.smootherstep(seconds, 0, glide);
          camera.position.lerpVectors(from, to, t);
          camera.position.y += 4 * rise * t * (1 - t);
          focus.lerpVectors(focusFrom, rest, t);
          // Look between the ball and where it will stop, so both stay in view.
          aim.copy(at).sub(camera.position).normalize();
          toRest.copy(rest).sub(camera.position).normalize();
          aim.add(toRest).add(camera.position);
          turn.setFromRotationMatrix(facing.lookAt(camera.position, aim, camera.up));
          camera.quaternion.slerp(turn, 1 - Math.exp(-5 * delta));
        }
        if (moving && seconds >= shot.stopped)
          stopped(Math.hypot(rest.x - pin[0], rest.z - pin[1]));
      }
      show();
    },
  };
}
