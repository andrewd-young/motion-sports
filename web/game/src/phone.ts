import * as T from 'three';
import { answerer } from 'shared/direct';
import { decodeMotion, later, motionFrameLength, type Motion } from 'shared/motion';
import { connect, version, type Phone, type Refusal } from 'shared/socket';
import { keep, kept } from './keep';
import { prediction } from './prediction';
import { upright } from './upright';

// Milliseconds of silence after which a phone may be held in any way again. They only send
// motion while they have something to do.
const quiet = 1000;
const slots = 8;
// The slots after those are for players without a phone. See dev.ts.
export const standIn = slots;
// Where the room is kept, to return to it after a reload.
const room = 'room';

// Open a room and follow the phones in it. Poses turn a phone's axes (x right, y top edge, z out of the screen) to the world's.
export function phones(on: {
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
}) {
  const each = Array.from({ length: 2 * slots }, () => ({
    pose: new T.Quaternion(),
    predicted: prediction(),
    at: -Infinity,
    sequence: 0,
    roundTrip: 0,
    // Whether its readings are made up just now.
    made: false,
  }));
  let frames = 0,
    fastest = 0,
    newest = each[0],
    // Readings that came straight from the phone before the server's copy.
    direct = 0,
    quality = '';
  // Returns whether it was news. Most come twice, and a few out of order.
  function read(slot: number, latest: Motion) {
    const phone = each[slot],
      now = performance.now(),
      first = now - phone.at > quiet;
    if (!first && !later(latest.sequence, phone.sequence)) return false;
    phone.at = now;
    phone.sequence = latest.sequence;
    phone.pose.fromArray(latest.orientation).premultiply(upright);
    fastest = Math.max(fastest, Math.hypot(...latest.rotationRate));
    frames++;
    newest = phone;
    if (first) {
      phone.predicted.reset();
      on.align(slot);
    }
    on.motion(slot, latest, phone.predicted.read(now, phone.pose, latest));
    return true;
  }
  const paths = Array.from({ length: slots }, (_, slot) =>
    answerer(
      (signal) => {
        link.send({ type: 'signal', slot, signal });
      },
      (frame) => {
        if (frame.byteLength === motionFrameLength && !each[slot].made)
          direct += Number(read(slot, decodeMotion(frame)));
      },
    ),
  );
  const link = connect({
    greet: () => ({ type: 'host', version, ...(kept(room) as { code: string; key: string }) }),
    message(message) {
      switch (message.type) {
        case 'hosting':
          keep(room, { code: message.code, key: message.key });
          on.open(message.code);
          break;
        case 'roster':
          paths.forEach((path, slot) => {
            if (!message.phones.some((each) => each.slot === slot && each.connected)) path.close();
          });
          on.roster(message.phones);
          break;
        case 'left':
          on.left(message.id);
          break;
        case 'refused':
          link.stop();
          on.refused(message.reason);
          break;
        case 'signal':
          if (message.slot !== undefined) paths[message.slot].hear(message.signal);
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
      const slot = new DataView(frame).getUint8(0);
      if (!each[slot].made) read(slot, decodeMotion(frame, 1));
    },
    closed: on.closed,
  });
  setInterval(() => {
    quality = frames
      ? `${frames} readings/s · ${Math.round((100 * direct) / frames)}% direct · server ${Math.round(newest.roundTrip / 2)} ms · peak ${Math.round(fastest)}°/s`
      : 'No motion';
    frames = fastest = direct = 0;
    link.send({ type: 'ping', time: performance.now() });
  }, 1000);
  return {
    // The pose in a phone's newest reading.
    pose: (slot: number) => each[slot].pose,
    // Its likely pose in a frame at this time, for drawing. Call once per frame.
    predict: (slot: number, at: number) => each[slot]?.predicted.at(at),
    // Tell one phone what to show, or all of them.
    show(state: unknown, slot?: number) {
      if (slot !== undefined && slot >= standIn) return;
      link.send({ type: 'state', slot, state });
    },
    // How well they are getting through.
    quality: () => quality,
    // Take this reading in place of the phone's, or none to go back to the phone.
    test(slot: number, frame?: ArrayBuffer) {
      const phone = each[slot];
      // Either way it may be held in any way now.
      if (phone.made !== !!frame) phone.at = -Infinity;
      phone.made = !!frame;
      if (frame) read(slot, decodeMotion(frame));
    },
    remove(id: string) {
      link.send({ type: 'remove', id });
    },
  };
}
