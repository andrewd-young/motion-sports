import type * as T from 'three';
import { decodeMotion, type Motion } from 'shared/motion';
import { connect } from 'shared/socket';
import { prediction } from './prediction';
import { upright } from './upright';

// Follow the phone and show how well it is getting through. Poses turn the
// phone's axes (x right, y top edge, z out of the screen) to the world's.
export function phone(
  label: HTMLElement,
  on: {
    connect: () => void;
    disconnect: () => void;
    // The first reading from a phone, which may be held in any way.
    align: () => void;
    // Something the player chose on the phone.
    action: (action: unknown) => void;
    // Every reading, and how many seconds ago it will have happened once seen.
    motion: (motion: Motion, late: number) => void;
  },
  orientation: T.Quaternion,
) {
  const predicted = prediction();
  let latest: Motion | undefined,
    phones = 0,
    frames = 0,
    fastest = 0,
    roundTrip = 0,
    // Whether a test swing stands in for the phone.
    testing = false;
  // Start over with a phone that may be held in any way, and has its own clock.
  function forget() {
    latest = undefined;
    predicted.reset();
  }
  function read(frame: ArrayBuffer) {
    const first = !latest;
    latest = decodeMotion(frame);
    orientation.fromArray(latest.orientation).premultiply(upright);
    fastest = Math.max(fastest, Math.hypot(...latest.rotationRate));
    frames++;
    if (first) on.align();
    on.motion(latest, predicted.read(performance.now(), orientation, latest));
  }
  const link = connect({
    message(message) {
      if (message.type === 'peers') {
        if (message.count > phones) {
          if (!testing) forget();
          on.connect();
        } else if (phones && !message.count) on.disconnect();
        phones = message.count;
      } else if (message.type === 'pong') roundTrip = performance.now() - message.time;
      else if (message.type === 'action' && message.action) on.action(message.action);
    },
    motion(frame) {
      if (!testing) read(frame);
    },
    closed() {
      if (phones) on.disconnect();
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
    // The likely pose in a frame at this time, for drawing. Call once per frame.
    predict: (at: number) => predicted.at(at),
    connected: () => phones > 0,
    // Take this reading in place of the phone's, or none to go back to the phone.
    test: (frame: ArrayBuffer | undefined) => {
      if (testing !== !!frame) forget();
      testing = !!frame;
      if (frame) read(frame);
    },
    show: (state: unknown) => {
      link.send({ type: 'state', state });
    },
  };
}
