import * as T from 'three';
import { decodeMotion, motionFrameLength, type Motion } from 'shared/motion';
import { connect, version, type Phone, type Refusal } from 'shared/socket';
import { keep, kept } from './keep';
import { prediction } from './prediction';

// The phone reports its pose with Z up. three.js has Y up.
const upright = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);
// Milliseconds of silence after which a phone may be held in any way again. They only send
// motion while they have something to do.
const quiet = 1000;
const slots = 8;
// Where the room is kept, to return to it after a reload.
const room = 'room';

// Open a room, follow the phones in it and show how well one is getting through. Poses turn
// a phone's axes (x right, y top edge, z out of the screen) to the world's.
export function phones(
  label: HTMLElement,
  on: {
    // The room is open, and this is its code.
    open: (code: string) => void;
    // The server cannot be reached. It keeps trying.
    closed: () => void;
    // The server does not want this page, and it will not try again.
    refused: (reason: Refusal) => void;
    // Everyone in the room, whenever that changes.
    roster: (phones: readonly Phone[]) => void;
    // This player has gone for good.
    left: (id: string) => void;
    // The first reading after a pause, when the phone may be held in any way.
    align: (slot: number) => void;
    // Something a player chose on their phone.
    action: (slot: number, action: unknown) => void;
    // Every reading, and how many seconds ago it will have happened once seen.
    motion: (slot: number, motion: Motion, late: number) => void;
  },
) {
  const each = Array.from({ length: slots }, () => ({
    pose: new T.Quaternion(),
    predicted: prediction(),
    at: -Infinity,
    roundTrip: 0,
  }));
  let frames = 0,
    fastest = 0,
    newest = each[0];
  const link = connect({
    greet: () => ({ type: 'host', version, ...(kept(room) as { code: string; key: string }) }),
    message(message) {
      switch (message.type) {
        case 'hosting':
          keep(room, { code: message.code, key: message.key });
          on.open(message.code);
          break;
        case 'roster':
          on.roster(message.phones);
          break;
        case 'left':
          on.left(message.id);
          break;
        case 'refused':
          link.stop();
          on.refused(message.reason);
          break;
        case 'pong':
          if (message.slot !== undefined)
            each[message.slot].roundTrip = performance.now() - message.time;
          break;
        case 'action':
          if (message.slot !== undefined && message.action) on.action(message.slot, message.action);
          break;
      }
    },
    motion(frame) {
      if (frame.byteLength !== 1 + motionFrameLength) return;
      const slot = new DataView(frame).getUint8(0),
        phone = each[slot],
        now = performance.now(),
        first = now - phone.at > quiet;
      const latest = decodeMotion(frame, 1);
      phone.at = now;
      phone.pose.fromArray(latest.orientation).premultiply(upright);
      fastest = Math.max(fastest, Math.hypot(...latest.rotationRate));
      frames++;
      newest = phone;
      if (first) {
        phone.predicted.reset();
        on.align(slot);
      }
      on.motion(slot, latest, phone.predicted.read(now, phone.pose, latest));
    },
    closed: on.closed,
  });
  setInterval(() => {
    label.textContent = frames
      ? `${frames} readings/s · ${Math.round(newest.roundTrip / 2)} ms delay · peak ${Math.round(fastest)}°/s`
      : 'No motion';
    frames = fastest = 0;
    link.send({ type: 'ping', time: performance.now() });
  }, 1000);
  return {
    // The pose in a phone's newest reading.
    pose: (slot: number) => each[slot].pose,
    // Its likely pose in a frame at this time, for drawing. Call once per frame.
    predict: (slot: number, at: number) => each[slot]?.predicted.at(at),
    // Tell one phone what to show, or all of them.
    show(state: unknown, slot?: number) {
      link.send({ type: 'state', slot, state });
    },
    remove(id: string) {
      link.send({ type: 'remove', id });
    },
  };
}
