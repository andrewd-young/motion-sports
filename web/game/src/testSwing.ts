import { encodeMotion, type Vector } from 'shared/motion';
import * as T from 'three';
import { upright } from './upright.ts';

// Milliseconds between a phone's readings.
const spacing = 1000 / 60;

// A moment in a swing: seconds from its start, then angles in degrees.
export type Key = readonly [at: number, ...angles: number[]];

// Eases through the keys without passing any of them, like a monotone cubic.
function between(keys: readonly Key[], at: number, to: number[]) {
  const last = keys.length - 1;
  at = Math.min(Math.max(at, keys[0][0]), keys[last][0]);
  let i = 0;
  while (i < last - 1 && at > keys[i + 1][0]) i++;
  const from = keys[i],
    next = keys[i + 1] ?? from,
    span = next[0] - from[0] || 1,
    u = (at - from[0]) / span;
  const rise = (k: number, c: number) =>
    (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]);
  const slope = (k: number, c: number) => {
    if (k <= 0 || k >= last) return 0;
    const a = rise(k - 1, c),
      b = rise(k, c);
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  };
  for (let c = 1; c < from.length; c++)
    to[c - 1] =
      (1 + 2 * u) * (1 - u) ** 2 * from[c] +
      u * (1 - u) ** 2 * span * slope(i, c) +
      u * u * (3 - 2 * u) * next[c] -
      u * u * (1 - u) * span * slope(i + 1, c);
  return to;
}

// Development tool. Stands in for a phone, so a swing made of keys goes through everything a
// real one does: decoding, prediction, and each sport's own reading and drawing. The sport
// says how a phone is turned for a set of angles. The last key is held until stop.
export function testSwing(
  feed: (frame: ArrayBuffer | undefined) => void,
  pose: (angles: readonly number[], to: T.Quaternion) => void,
) {
  const angles: number[] = [],
    before = new T.Quaternion(),
    after = new T.Quaternion(),
    now = new T.Quaternion(),
    flat = upright.clone().invert();
  let keys: Key[] | undefined,
    started = 0,
    next = 0,
    sequence = 0,
    timer: ReturnType<typeof setInterval> | undefined,
    done: (() => void) | undefined;
  const turned = (at: number, to: T.Quaternion) => {
    pose(between(keys!, at, angles), to);
    return to;
  };
  function reading(time: number) {
    const at = (time - started) / 1000,
      half = spacing / 2000;
    turned(at - half, before);
    turned(at + half, after);
    turned(at, now);
    // The turn about the phone's own axes, in degrees a second.
    const turn = before.invert().multiply(after);
    if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    const sine = Math.hypot(turn.x, turn.y, turn.z),
      rate = sine && T.MathUtils.radToDeg(2 * Math.atan2(sine, turn.w)) / (2 * half) / sine;
    const { x, y, z, w } = now.premultiply(flat);
    return encodeMotion({
      sequence: sequence++ % 65536,
      time,
      rotationRate: [turn.x * rate, turn.y * rate, turn.z * rate] as Vector,
      acceleration: [0, 0, 0],
      orientation: [x, y, z, w],
    });
  }
  function send() {
    const time = performance.now();
    // A reading can start another swing or end this one.
    while (keys && next <= time) {
      const at = next;
      next += spacing;
      feed(reading(at));
    }
    if (!keys || time < started + 1000 * keys[keys.length - 1][0]) return;
    const then = done;
    done = undefined;
    then?.();
  }
  function stop() {
    if (!keys) return;
    clearInterval(timer);
    keys = done = undefined;
    feed(undefined);
  }
  return {
    playing: () => !!keys,
    // Move through these keys, starting now from wherever the last ones have got to, or
    // from the first if none are playing. Then do this, if anything.
    play(moves: readonly Key[], then?: () => void) {
      const time = performance.now();
      if (keys) {
        const here = between(keys, (time - started) / 1000, angles).slice();
        keys = [[0, ...here], ...moves.filter(([at]) => at > 0)];
      } else {
        keys = [...moves];
        next = time;
        timer = setInterval(send, 4);
      }
      started = time;
      done = then;
      send();
    },
    stop,
  };
}
