import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { address, curve, golfSwing, type Strike } from './golfSwing.ts';

const turn = (x: number, y: number, z: number, degrees: number) =>
  new T.Quaternion().setFromAxisAngle(
    new T.Vector3(x, y, z).normalize(),
    (degrees * Math.PI) / 180,
  );
// The way a club turns through a swing, and the way it rolls in the wrists.
const plane = new T.Vector3(1, 0, 0).applyQuaternion(address);
const through = (degrees: number) => turn(plane.x, plane.y, plane.z, degrees);
const roll = (degrees: number) => turn(0, 1, 0, degrees);

// People face anywhere, roll the phone any way in the hand and hold it at
// different slopes, here in degrees more or less steep than a club.
const players = [
  { heading: 0, grip: 0, slope: 0 },
  { heading: 130, grip: 70, slope: 0 },
  { heading: -90, grip: -40, slope: 20 },
  { heading: 45, grip: 180, slope: -20 },
  { heading: 200, grip: 10, slope: 28 },
];
function player({ heading, grip, slope }: (typeof players)[number]) {
  const swing = golfSwing();
  let at = 0;
  // The phone's pose when the club has turned this far, with the wrists rolled.
  const read = (degrees: number, wrists = 0, speed = 300) =>
    swing.read(
      turn(0, 1, 0, heading)
        .multiply(turn(0, 0, 1, slope))
        .multiply(through(degrees))
        .multiply(address)
        .multiply(roll(wrists + grip)),
      speed,
      1 / 60,
    );
  for (let i = 0; i < 60; i++) read(0, 0, 0);
  return {
    swing,
    hold: (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) read(at, 0, 0);
    },
    // Returns the strike if the club passed the ball on the way.
    move: (to: number, wrists = 0, speed = 300) => {
      let strike: Strike | undefined;
      const steps = Math.ceil(Math.abs(to - at) / 12) || 1,
        from = at;
      for (let i = 1; i <= steps; i++)
        strike = read(from + ((to - from) * i) / steps, wrists, speed) ?? strike;
      at = to;
      return strike;
    },
  };
}
for (const kind of players)
  void test(`any stance works: ${JSON.stringify(kind)}`, () => {
    const { swing, move } = player(kind);
    assert.ok(swing.club.angleTo(address) < 0.01, 'the club starts at the ball');
    assert.ok(swing.hands.length() < 0.01, 'the hands start at rest');

    move(-240);
    assert.ok(swing.hands.y > 0.5 && swing.hands.y < 1, `top of backswing ${swing.hands.y}`);
    move(0);
    assert.ok(swing.hands.length() < 0.01, 'the hands return to the ball');
    assert.ok(Math.abs(swing.face()) < 1, 'an unrolled face is square');
    move(200);
    assert.ok(swing.hands.y > 0.5, 'the hands finish high');

    move(0, 20);
    assert.ok(swing.face() > 10, `rolled open ${swing.face()}`);
    move(0, -20);
    assert.ok(swing.face() < -10, `rolled closed ${swing.face()}`);
  });

void test('the hands pass where a golfer has them', () => {
  const { swing, move } = player(players[0]);
  // From between the shoulders, 0.6 above where the hands start.
  const rise = (degrees: number) => {
    move(degrees);
    return swing.hands.y - 0.6;
  };
  assert.ok(rise(-90) < -0.35, 'near the thigh with the shaft level');
  assert.ok(Math.abs(rise(-180)) < 0.12, 'level with the shoulders with the shaft upright');
  assert.ok(rise(-255) > 0.1, 'above the shoulders at the top');
  move(0);
  move(90);
  assert.ok(-swing.hands.z > 0.4, `thrown out toward the target ${-swing.hands.z}`);
});

void test('the hands move without jumps', () => {
  const { swing, move } = player(players[0]);
  const last = swing.hands.clone();
  for (let angle = 0; angle > -300; angle -= 5) {
    move(angle);
    assert.ok(swing.hands.distanceTo(last) < 0.1, `jumped at ${angle}°`);
    last.copy(swing.hands);
  }
});

void test('wrist roll curves the shot', () => {
  const hit = (wrists: number) => {
    const { move } = player(players[1]);
    assert.equal(move(-110), undefined, 'nothing is hit going back');
    return move(100, wrists);
  };
  assert.equal(hit(0)?.curve, 0);
  assert.equal(hit(5)?.curve, 0, 'small rolls are forgiven');
  assert.ok(hit(25)!.curve > 5, 'open slices');
  assert.ok(hit(-25)!.curve < -5, 'closed hooks');
  assert.ok(Math.abs(hit(0)!.backswing - 110) < 1);
});

void test('settling over the ball is not a shot', () => {
  const { move } = player(players[0]);
  move(-15);
  assert.equal(move(15), undefined);
});

void test('a gentle tap counts only with a putter', () => {
  const { swing, move } = player(players[0]);
  move(-15, 0, 80);
  assert.equal(move(15, 0, 80), undefined, 'with an iron');
  swing.putt(true);
  move(-15, 0, 80);
  assert.ok(move(15, 0, 80), 'with a putter');
  move(-12, 0, 30);
  assert.equal(move(12, 0, 30), undefined, 'settling over a putt');
});

void test('a big swing is forgiven more, the same both ways', () => {
  assert.equal(curve(-13, 230), 0);
  assert.equal(curve(13, 230), 0);
  assert.equal(curve(13, 80), 5);
  assert.equal(curve(-13, 80), -5);
  assert.equal(curve(90, 230), 30, 'the worst miss stays playable');
});

void test('a pause at the top keeps the shot', () => {
  const { move, hold } = player(players[0]);
  move(-50);
  hold(0.6);
  const strike = move(40);
  assert.ok(Math.abs(strike!.backswing - 50) < 1);
});

void test('fidgeting away from the ball is not a shot', () => {
  const { move, hold } = player(players[0]);
  move(-50);
  hold(2);
  assert.equal(move(-58), undefined);
  assert.equal(move(-42), undefined);
});

void test('swinging too far around is not a shot', () => {
  const { move } = player(players[0]);
  assert.equal(move(-340), undefined, 'going back');
  assert.ok(move(340), 'one shot on the way through');
  assert.equal(move(60), undefined, 'lowering the club afterward');
});

void test('a new shot waits until the player holds still', () => {
  const { swing, move, hold } = player(players[0]);
  move(-110);
  assert.ok(move(100));
  swing.wait();
  move(-60);
  assert.equal(move(20), undefined, 'lowering the club');
  move(0);
  hold(0.5);
  move(-110);
  assert.ok(move(100));
});
