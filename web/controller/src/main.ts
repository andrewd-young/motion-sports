import { encodeMotion, type Quaternion, type Vector } from 'shared/motion';
import { connect } from 'shared/socket';
import { advance, toQuaternion } from './orientation';

const element = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;
const status = element('status'),
  connectButton = element('connect'),
  calibrateButton = element('calibrate');

// iOS asks the player first, and only from inside a tap.
type Guarded = { requestPermission?: () => Promise<PermissionState> };
async function allowSensors() {
  const answers = await Promise.all(
    [DeviceMotionEvent, DeviceOrientationEvent].map(async (sensor) =>
      (sensor as Guarded).requestPermission?.(),
    ),
  );
  return !answers.includes('denied');
}

// A dimmed screen pauses the page. The lock is lost whenever the page is hidden.
async function keepAwake() {
  if (document.visibilityState !== 'visible') return;
  try {
    await navigator.wakeLock.request('screen');
  } catch {
    // Not supported, or refused to save power. The game still works.
  }
}

function start() {
  let online = false,
    games = 0,
    sequence = 0,
    frames = 0,
    orientation: Quaternion | undefined,
    oriented = 0;
  const link = connect({
    message(message) {
      if (message.type !== 'peers') return;
      online = true;
      games = message.count;
    },
    closed() {
      online = false;
    },
  });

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
    const age = Math.min(50, Math.max(0, timeStamp - oriented)) / 1000;
    link.sendMotion(
      encodeMotion({
        sequence: sequence++,
        time: timeStamp,
        rotationRate: turn,
        acceleration: push,
        orientation: advance(orientation, turn, age),
      }),
    );
    frames++;
  });

  calibrateButton.addEventListener('click', () => {
    link.send({ type: 'calibrate' });
  });
  document.addEventListener('visibilitychange', () => void keepAwake());
  setInterval(() => {
    if (!online) status.textContent = 'Looking for the server…';
    else if (!frames) status.textContent = 'This device is not sending motion.';
    else if (!games) status.textContent = 'Open the game on your computer.';
    else status.textContent = `Connected · ${frames} readings a second`;
    frames = 0;
  }, 1000);
}

connectButton.addEventListener('click', () => {
  void (async () => {
    if (!window.isSecureContext) {
      status.textContent = 'Motion sensors need HTTPS. See "Testing on a phone" in the README.';
      return;
    }
    // Both requests must begin before the tap is used up.
    const [allowed] = await Promise.all([allowSensors().catch(() => false), keepAwake()]);
    if (!allowed) {
      status.textContent = 'Motion access was refused. Allow it for this site, then reload.';
      return;
    }
    connectButton.hidden = true;
    calibrateButton.hidden = element('hint').hidden = false;
    status.textContent = 'Connecting…';
    start();
  })();
});
