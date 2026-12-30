import { encodeMotion, type Quaternion, type Vector } from 'shared/motion';
import { advance, toQuaternion } from './orientation';

// iOS asks the player first, and only from inside a tap.
type Guarded = { requestPermission?: () => Promise<PermissionState> };
export async function allowSensors() {
  const answers = await Promise.all(
    [DeviceMotionEvent, DeviceOrientationEvent].map(async (sensor) =>
      (sensor as Guarded).requestPermission?.(),
    ),
  );
  return !answers.includes('denied');
}

// A dimmed screen pauses the page. The lock is lost whenever the page is hidden.
export async function keepAwake() {
  if (document.visibilityState !== 'visible') return;
  try {
    await navigator.wakeLock.request('screen');
  } catch {
    // Not supported, or refused to save power. The game still works.
  }
}

// Pass on every reading, ready to send, with the pose it holds and its time.
export function readSensors(
  read: (frame: ArrayBuffer, orientation: Quaternion, time: number) => void,
) {
  let sequence = 0,
    orientation: Quaternion | undefined,
    oriented = 0;
  window.addEventListener('deviceorientation', ({ alpha, beta, gamma, timeStamp }) => {
    if (alpha === null || beta === null || gamma === null) return;
    orientation = toQuaternion(alpha, beta, gamma);
    oriented = timeStamp;
  });
  window.addEventListener('devicemotion', ({ rotationRate, acceleration, timeStamp }) => {
    if (!orientation || rotationRate?.alpha == null) return;
    // Browsers report the turn about x, y and z as alpha, beta and gamma. That
    // is not the order deviceorientation uses.
    const turn: Vector = [rotationRate.alpha, rotationRate.beta ?? 0, rotationRate.gamma ?? 0];
    const push: Vector = [acceleration?.x ?? 0, acceleration?.y ?? 0, acceleration?.z ?? 0];
    // The pose comes separately, often just after the motion it belongs with, so
    // the one at hand is a reading old. Bring it up to date.
    const age = Math.min(50, Math.max(0, timeStamp - oriented)) / 1000,
      now = advance(orientation, turn, age);
    const frame = encodeMotion({
      sequence: sequence++,
      time: timeStamp,
      rotationRate: turn,
      acceleration: push,
      orientation: now,
    });
    read(frame, now, timeStamp);
  });
}
