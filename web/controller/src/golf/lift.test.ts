import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toQuaternion } from '../orientation.ts';
import { liftDetector } from './lift.ts';

type Angles = [alpha: number, beta: number, gamma: number];
const address: Angles = [10, -60, 0],
  reading: Angles = [10, 45, 0];

// Play poses at 60 a second, moving evenly from each to the next. Counts the lifts.
function play(steps: [to: Angles, seconds: number][], start = address) {
  const detector = liftDetector();
  let from = start,
    time = 0,
    lifts = 0;
  for (const [to, seconds] of steps) {
    const frames = Math.round(seconds * 60);
    for (let i = 1; i <= frames; i++) {
      const [a, b, c] = from.map((angle, k) => angle + ((to[k]! - angle) * i) / frames) as Angles;
      if (detector.read(toQuaternion(a, b, c), (time += 1000 / 60))) lifts++;
    }
    from = to;
  }
  return lifts;
}

void test('lifting the phone to read it counts once', () => {
  assert.equal(
    play([
      [address, 1],
      [reading, 0.5],
      [reading, 3],
    ]),
    1,
  );
});

void test('lifting from a grip on its side counts too', () => {
  assert.equal(
    play(
      [
        [[10, 0, 80], 1],
        [reading, 0.5],
        [reading, 2],
      ],
      [10, 0, 80],
    ),
    1,
  );
});

void test('a glance is not long enough', () => {
  assert.equal(
    play([
      [address, 1],
      [reading, 0.3],
      [reading, 0.7],
      [address, 0.3],
    ]),
    0,
  );
});

void test('a phone still being read has not been lifted', () => {
  assert.equal(play([[reading, 5]], reading), 0);
});

void test('holding still over the ball never counts', () => {
  assert.equal(play([[address, 10]]), 0);
  // Gripped with the screen turned up, as far as a stance could go.
  assert.equal(play([[[10, -20, 0], 10]]), 0);
});

void test('a slow swing with a held finish never counts', () => {
  // A turn about a line level with the ground and toward the target, as the club's is.
  const detector = liftDetector();
  const half = Math.PI / 360;
  let time = 0;
  const pose = (turn: number) => {
    // Pointing down with the screen toward the target, then swung about that line.
    const [x, y, z, w] = toQuaternion(0, -90, 0),
      s = Math.sin(turn * half),
      c = Math.cos(turn * half);
    return detector.read(
      [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y],
      (time += 1000 / 60),
    );
  };
  for (let turn = 0; turn <= 200; turn += 2) assert.equal(pose(turn), false);
  for (let turn = 200; turn >= -200; turn -= 10) assert.equal(pose(turn), false);
  for (let i = 0; i < 200; i++) assert.equal(pose(-200), false);
});

void test('a pause in the readings does not count as holding', () => {
  const detector = liftDetector();
  detector.read(toQuaternion(...address), 0);
  detector.read(toQuaternion(...reading), 100);
  assert.equal(detector.read(toQuaternion(...reading), 5000), false);
});
