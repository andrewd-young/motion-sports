import * as T from 'three';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barrel, batProfile, batSwing, pitchAt } from './swing.ts';

const degrees = Math.PI / 180,
  up = new T.Vector3(0, 1, 0),
  out = new T.Vector3(0, 0, 1);
// The phone with the bat turned this far toward the pitcher and the barrel this high.
const pose = (turn: number, lift = 0) =>
  new T.Quaternion()
    .setFromAxisAngle(up, turn * degrees)
    .multiply(new T.Quaternion().setFromAxisAngle(out, (lift - 90) * degrees));

// A bat on screen, with the distance and top speed of its hands.
function drawn() {
  const swing = batSwing(),
    bat = new T.Object3D(),
    before = new T.Vector3();
  swing.calibrate(pose(0));
  swing.draw(pose(0), bat);
  let turn = 0,
    lift = 0;
  const moved = { length: 0, fastest: 0 };
  return {
    swing,
    bat,
    moved,
    // Turn steadily to a new pose.
    to(nextTurn: number, nextLift: number, seconds: number, rate = 60) {
      const frames = Math.max(1, Math.round(seconds * rate));
      const fromTurn = turn,
        fromLift = lift;
      for (let i = 1; i <= frames; i++) {
        turn = fromTurn + ((nextTurn - fromTurn) * i) / frames;
        lift = fromLift + ((nextLift - fromLift) * i) / frames;
        before.copy(bat.position);
        swing.draw(pose(turn, lift), bat, seconds / frames);
        const step = before.distanceTo(bat.position);
        moved.length += step;
        moved.fastest = Math.max(moved.fastest, (step * frames) / seconds);
      }
      return bat.position.clone();
    },
  };
}
const near = (a: T.Vector3, x: number, y: number, z: number, within = 0.01) =>
  assert.ok(a.distanceTo(new T.Vector3(x, y, z)) < within, a.toArray().join(', '));

void test('the hands travel smoothly through a full swing', () => {
  for (const rate of [60, 240])
    for (const speed of [600, 1000, 1500]) {
      const player = drawn();
      const load = player.to(-130, 0, 1);
      near(load, -1, 1.36, 0.6);
      player.moved.length = player.moved.fastest = 0;
      near(player.to(0, 0, 130 / speed, rate), -0.73, 1.015, 0);
      const finish = player.to(240, 0, 240 / speed, rate);
      near(finish, -1.18, 1.48, -0.14);
      assert.ok(load.distanceTo(finish) > 0.7);
      assert.ok(player.moved.length > 1.6 && player.moved.length < 1.8);
      assert.ok(player.moved.fastest < 0.0085 * speed);
    }
  // No sudden change of direction or pace between neighboring poses.
  const player = drawn();
  player.to(-130, 0, 1);
  const a = player.bat.position.clone(),
    b = player.to(-129, 0, 0.005),
    step = new T.Vector3(),
    last = b.clone().sub(a);
  for (let turn = -128; turn <= 240; turn++) {
    a.copy(b);
    b.copy(player.to(turn, 0, 0.005));
    step.subVectors(b, a);
    assert.ok(step.distanceTo(last) < 0.0015, `at ${turn}`);
    last.copy(step);
  }
});

void test('the hands never jump', () => {
  // Waggle around an upright bat, where the heading spins.
  const player = drawn();
  near(player.to(-100, 75, 1), -1, 1.42, 0.56);
  for (let i = 0; i < 12; i++) player.to(i % 2 ? -250 : 40, i % 3 ? 82 : 60, 0.15);
  near(player.to(-100, 75, 1), -1, 1.42, 0.56);
  // A slow check, then a full swing with a stall in the middle.
  player.to(-20, 5, 0.6);
  player.to(-130, 45, 0.6);
  player.to(-60, 10, 0.07);
  player.to(60, 0, 0.1, 10);
  player.to(260, 30, 0.2);
  // Carry on round to the load, and rest.
  player.to(250, 50, 0.3);
  near(player.to(250, 60, 2), -1, 1.42, 0.56);
  assert.ok(player.moved.fastest < 14.01, `${player.moved.fastest} m/s`);
});

void test('a finish held still becomes the next load, and turns never wind up', () => {
  const player = drawn();
  player.to(-130, 0, 0.5);
  player.to(230, 0, 0.4);
  near(player.to(230, 0, 2), -1, 1.36, 0.6);
  // Spinning on the spot for three turns leaves the next swing where it was.
  player.to(230 + 1080, 0, 2);
  player.to(230 + 1080, 0, 2);
  near(player.to(360 * 4, 0, 0.2), -0.73, 1.015, 0);
  player.swing.calibrate(pose(0));
  near(player.to(360 * 4, 0, 1), -0.73, 1.015, 0);
  // After lost readings the bat starts afresh.
  player.to(360 * 4 + 200, 0, 0.2);
  player.swing.draw(pose(-130), player.bat, 1);
  near(player.bat.position, -1, 1.36, 0.6);
});

// Swing past square at a steady rate, with the pitch this many seconds from the plate.
function drive(lift: number, error: number, hz = 60, speed = 600, held = 0, facing = 0) {
  const swing = batSwing();
  swing.calibrate(pose(facing, held));
  for (let i = -hz; i < hz / 3; i++) {
    const t = (i + 0.5) / hz,
      turn = T.MathUtils.clamp(t * speed, -120, 200);
    const contact = swing.read(pose(facing + turn, lift), 5000 + t * 1000, t + error, 1.25, speed);
    if (contact) return { ...contact, turn };
  }
}

void test('a well timed swing hits at any natural tilt, however the bat was lined up', () => {
  for (const held of [20, 0, -20, -45])
    for (const facing of [0, 130])
      for (const lift of [0, -10, -20, -30, -40]) {
        const contact = drive(lift, 0, 60, 600, held, facing);
        assert.ok(contact, `held ${held}, swung ${lift}`);
        assert.ok(Math.abs(contact.error) < 0.003);
        assert.ok(Math.abs(contact.under) < 0.45);
      }
});

void test('a slower swing hits at a natural tilt and is as fast as it turned', () => {
  for (const speed of [240, 340, 600])
    for (const lift of [25, 0, -30, -40]) {
      const contact = drive(lift, 0, 60, speed);
      assert.ok(contact, `${speed} at ${lift}`);
      assert.ok(Math.abs(contact.speed - speed) < 0.05 * speed);
    }
});

void test('a bat tipped up by bent arms meets the ball as well at any speed', () => {
  const { under } = drive(30, 0, 60, 300)!;
  for (const speed of [240, 400, 600, 800])
    for (const lift of [30, 35])
      assert.ok(Math.abs(drive(lift, 0, 60, speed)!.under - under) < 0.08, `${speed} at ${lift}`);
});

void test('the hands rise to the stance as the bat is lifted from the plate', () => {
  const player = drawn();
  player.to(0, 0, 1);
  assert.ok(player.to(0, 75, 0.7).y > 1.25);
  near(player.to(0, 90, 0.3), -1, 1.42, 0.56);
  // And stay there while an upright bat sways.
  player.to(-45, 60, 0.5);
  for (const turn of [-5, -45, -5]) assert.ok(player.to(turn, 60, 0.5).y > 1.2);
});

void test('the hands stay put while the bat hangs down', () => {
  const player = drawn();
  player.to(0, -87, 1);
  player.to(0, -87, 1);
  player.moved.length = 0;
  for (const turn of [90, -90, 90, 0]) player.to(turn, -87, 0.4);
  assert.ok(player.moved.length < 0.1, `${player.moved.length}`);
});

void test('tilt still lifts or tops the ball, and a wild one misses', () => {
  // Steeper cuts further beneath the ball.
  let last = -1;
  for (const lift of [15, 5, -5, -15, -25, -35]) {
    const { under } = drive(lift, 0)!;
    assert.ok(under > last, `${lift}`);
    last = under;
  }
  assert.ok(Math.abs(drive(-10, 0)!.under) < 0.05);
  for (const [lift, error] of [
    [45, 0],
    [-65, 0],
    [30, 0.1],
    [-15, -0.25],
    [-15, 0.25],
  ])
    assert.equal(drive(lift, error), undefined);
});

void test('the bat on screen is the bat that hits', () => {
  // At this rate each reading is one step, so contact is in a pose that was read.
  const hz = 400,
    ball = new T.Vector3(),
    along = new T.Vector3();
  for (const [lift, error] of [
    [0, 0],
    [10, 0],
    [-10, 0],
    [0, -0.1],
    [0, 0.1],
  ]) {
    const contact = drive(lift, error, hz)!,
      player = drawn();
    player.to(-120, lift, 1);
    player.to(contact.turn, lift, (contact.turn + 120) / 600, hz);
    const radius = pitchAt(contact.turn / 600 + error, 1.25, ball) + barrel.radius;
    ball.sub(player.bat.position);
    along.copy(up).applyQuaternion(player.bat.quaternion);
    ball.addScaledVector(along, -T.MathUtils.clamp(ball.dot(along), barrel.from, barrel.to));
    assert.ok(Math.abs(ball.y / radius - contact.under) < 1e-3);
    assert.ok(ball.length() <= radius + 1e-6);
  }
  // The wood fills the part that hits.
  for (const [along, radius] of batProfile.slice(0, -1))
    if (along >= barrel.from) assert.ok(barrel.radius - radius < 0.007);
  assert.equal(batProfile.at(-1)![0], barrel.to);
});
