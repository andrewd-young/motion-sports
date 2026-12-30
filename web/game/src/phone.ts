import * as T from 'three';
import { decodeMotion, type Motion } from 'shared/motion';
import { connect } from 'shared/socket';
import { prediction } from './prediction';

// The phone reports its pose with Z up. three.js has Y up.
const upright = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);

// Follow the phone and show how well it is getting through. Poses turn the
// phone's axes (x right, y top edge, z out of the screen) to the world's.
export function phone(
  label: HTMLElement,
  on: {
    connect: () => void;
    // The first reading from a phone, and the player pressing Calibrate.
    align: () => void;
    calibrate: () => void;
    // Every reading, and how many seconds ago it will have happened once seen.
    motion: (motion: Motion, late: number) => void;
  },
) {
  const orientation = new T.Quaternion(),
    predicted = prediction();
  let latest: Motion | undefined,
    phones = 0,
    frames = 0,
    fastest = 0,
    roundTrip = 0;
  const link = connect({
    message(message) {
      if (message.type === 'peers') {
        if (message.count > phones) {
          latest = undefined;
          predicted.reset();
          on.connect();
        }
        phones = message.count;
      } else if (message.type === 'pong') roundTrip = performance.now() - message.time;
      else if (message.type === 'calibrate' && latest) on.calibrate();
    },
    motion(frame) {
      const first = !latest;
      latest = decodeMotion(frame);
      orientation.fromArray(latest.orientation).premultiply(upright);
      fastest = Math.max(fastest, Math.hypot(...latest.rotationRate));
      frames++;
      // A new phone starts from however it is held now.
      if (first) on.align();
      on.motion(latest, predicted.read(performance.now(), orientation, latest));
    },
    closed() {
      phones = 0;
    },
  });
  setInterval(() => {
    label.textContent = !phones
      ? 'Waiting for a phone'
      : !frames
        ? 'Phone connected, no motion yet'
        : `${frames} readings/s · ${Math.round(roundTrip / 2)} ms delay · peak ${Math.round(fastest)}°/s`;
    frames = fastest = 0;
    link.send({ type: 'ping', time: performance.now() });
  }, 1000);
  return {
    // The newest reading's pose.
    pose: orientation,
    // The likely pose in a frame at this time, for drawing. Call once per frame.
    predict: (at: number) => predicted.at(at),
    connected: () => phones > 0,
  };
}
