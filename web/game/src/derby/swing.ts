import * as T from 'three';
import { gripAt } from '../grip.ts';

const driveSpeed = 310;
const address = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -Math.PI / 2);

// Ease the last few metres so a player can read the pitch at the plate.
export function pitchAt(error: number, duration: number, ball: T.Vector3) {
  const remain = Math.min(1, -error / duration);
  const u = 1 - remain * (0.2 + 0.8 * Math.abs(remain));
  ball.set(0, 1 + 2.1 * u * (1 - u), 18.44 * (u - 1));
  return 0.071 + 0.095 * Math.max(0, 1 - u);
}

// The hands turn with the shoulders. Through the zone they counter a little
// wrist tilt so a level swing stays at the height of the ball.
function place(direction: T.Vector3, hands: T.Vector3) {
  const raised = 1 - T.MathUtils.smoothstep(direction.x, 0.45, 1);
  hands.set(
    -0.73 - 0.19 * raised,
    1 + 0.25 * raised - 0.38 * direction.y * (1 - raised),
    0.16 * direction.z,
  );
}

export function batSwing() {
  const grip = gripAt(address, 0),
    rotation = new T.Quaternion(),
    direction = new T.Vector3(),
    previous = new T.Vector3(),
    from = new T.Vector3(),
    along = new T.Vector3(),
    hands = new T.Vector3(),
    ball = new T.Vector3(),
    relative = new T.Vector3();
  let feedback = 'No swing',
    last = -Infinity,
    back = false;
  return {
    feedback: () => feedback,
    calibrate(phone: T.Quaternion) {
      grip.calibrate(phone);
      feedback = 'No swing';
      last = -Infinity;
      back = false;
    },
    draw(phone: T.Quaternion, bat: T.Object3D) {
      grip.orient(phone, bat.quaternion);
      direction.set(0, 1, 0).applyQuaternion(bat.quaternion);
      place(direction, bat.position);
    },
    // Sweep the barrel between measured poses. Predictions are only for drawing.
    read(phone: T.Quaternion, time: number, error: number, duration: number, turn: number) {
      grip.orient(phone, rotation);
      direction.set(0, 1, 0).applyQuaternion(rotation);
      const dt = (time - last) / 1000;
      last = time;
      from.copy(previous);
      previous.copy(direction);
      if (dt <= 0 || dt > 0.085) back = false;
      if (direction.z > 0.3) back = true;
      if (!back || dt <= 0 || dt > 0.085) return;
      // Orientation samples sometimes jump. Limit the barrel's forward
      // speed to the total angular speed measured by the gyroscope.
      const speed = Math.min(turn, (((from.z - direction.z) / dt) * 180) / Math.PI);
      if (!Number.isFinite(speed) || speed < 95) return;
      if (from.z > 0 && direction.z <= 0 && direction.x > 0) {
        feedback =
          speed < driveSpeed
            ? 'Too slow'
            : error < -0.16
              ? 'Early'
              : error > 0.16
                ? 'Late'
                : direction.y > 0
                  ? 'Too high'
                  : 'Too low';
      }
      // Short settling movements and practice waggles can pass through the
      // zone. Only a drive can put the ball in play.
      if (speed < driveSpeed || Math.abs(error) > 0.33) return;
      const steps = Math.ceil(dt / 0.003);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        along.lerpVectors(from, direction, t).normalize();
        place(along, hands);
        const at = error - (1 - t) * dt;
        const radius = pitchAt(at, duration, ball);
        relative.subVectors(ball, hands);
        const reach = T.MathUtils.clamp(relative.dot(along), 0.49, 0.855);
        relative.addScaledVector(along, -reach);
        if (relative.lengthSq() > (radius + 0.035) ** 2) continue;
        back = false;
        // Estimate when the barrel would cross the plate, accounting for
        // the angle of the bat at contact and the speed of the pitch.
        const errorAtPlate = at + along.z / ((speed * Math.PI) / 180);
        // How far the barrel met the ball beneath its middle, or above it if negative.
        const under = relative.y / (radius + 0.035);
        return { error: errorAtPlate, speed, y: ball.y, z: ball.z, under };
      }
    },
  };
}
