import type { Motion } from 'shared/motion';
import * as T from 'three';

// Milliseconds from the quickest delivery of a reading to the screen showing it.
const lead = 20;
// Trust the last reading's turn this long, then slow smoothly to a
// stop. Wi-Fi often holds readings back for 100 ms.
const trusted = 100,
  slowing = 50;
// Milliseconds to ease out most of a wrong guess once the truth arrives.
const easing = 30;

const none = new T.Quaternion();

// Guesses how the phone is turned at the moment a frame is seen. Readings come
// late and in clumps, so this carries the newest one forward at the speed the phone
// was turning. Use it only for drawing: what happened is for the readings to say.
export function prediction() {
  const pose = new T.Quaternion(),
    guess = new T.Quaternion(),
    // What is still left of past wrong guesses.
    error = new T.Quaternion(),
    turned = new T.Quaternion(),
    axis = new T.Vector3();
  const reading = () => ({ pose: new T.Quaternion(), rate: new T.Vector3(), time: 0 });
  const newest = reading(),
    // The reading behind the last drawn frame.
    used = reading();
  // From the phone's clock to this page's, by the quickest delivery so far.
  let offset = Infinity,
    fresh = false,
    drawn = -Infinity;

  function carry({ pose, rate, time }: typeof newest, at: number, to: T.Quaternion) {
    const ahead = Math.max(0, at + lead - time - offset),
      over = Math.max(0, ahead - trusted);
    const span = Math.min(ahead, trusted) + slowing * (1 - Math.exp(-over / slowing));
    const speed = rate.length();
    axis.copy(rate).divideScalar(speed || 1);
    turned.setFromAxisAngle(axis, T.MathUtils.degToRad((speed * span) / 1000));
    // The phone reports its turn about its own axes.
    return to.copy(pose).multiply(turned);
  }

  return {
    // Forget the last phone. The next one has its own clock.
    reset() {
      offset = Infinity;
      drawn = -Infinity;
      fresh = false;
    },
    // Take a reading that arrived at this time, in milliseconds on this page's
    // clock, with the pose already turned to the world's axes. Returns how many
    // seconds ago it will have happened once it can be seen.
    read(at: number, phone: T.Quaternion, { time, rotationRate }: Motion) {
      // Let the offset creep up, in case the clocks drift or the network slows.
      if (offset < Infinity) offset += 0.001 * Math.max(0, time - newest.time);
      // No network holds a reading this long. The phone slept and its clock stopped.
      if (at - time - offset > 1000) offset = at - time;
      offset = Math.min(offset, at - time);
      newest.pose.copy(phone);
      newest.rate.fromArray(rotationRate);
      newest.time = time;
      fresh = true;
      return (at + lead - time - offset) / 1000;
    },
    // The pose to draw in a frame at this time, or undefined before any reading.
    at(at: number) {
      if (offset === Infinity) return undefined;
      carry(newest, at, guess);
      if (drawn === -Infinity) error.identity();
      else if (fresh) {
        // Carry on from where the last reading would have put it.
        carry(used, at, pose).multiply(error);
        error.copy(guess).invert().multiply(pose);
      }
      if (fresh) {
        const { pose, rate, time } = newest;
        used.pose.copy(pose);
        used.rate.copy(rate);
        used.time = time;
      }
      error.slerp(none, 1 - Math.exp(-Math.max(0, at - drawn) / easing));
      fresh = false;
      drawn = at;
      return pose.copy(guess).multiply(error);
    },
  };
}
