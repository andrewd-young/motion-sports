import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { address, curve, golfSwing, mirror, mirrorStrike, type Strike } from './golfSwing.ts';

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
  const read = (degrees: number, wrists = 0, speed = 300) => {
    const phone = turn(0, 1, 0, heading)
      .multiply(turn(0, 0, 1, slope))
      .multiply(through(degrees))
      .multiply(address)
      .multiply(roll(wrists + grip));
    const strike = swing.read(phone, speed, 1 / 60);
    swing.draw(phone, 1 / 60);
    return strike;
  };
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
  assert.equal(hit(3)?.curve, 0, 'small rolls are forgiven');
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
  move(-8, 0, 30);
  assert.ok(move(8, 0, 30), 'a tap-in');
  move(-8, 0, 20);
  assert.equal(move(8, 0, 20), undefined, 'settling over a putt');
});

void test('only a tiny roll flies straight, the same both ways', () => {
  assert.equal(curve(3), 0);
  assert.equal(curve(-3), 0);
  assert.equal(curve(13), 9);
  assert.equal(curve(-13), -9);
  assert.equal(curve(90), 30, 'the worst miss stays playable');
});

void test('the ball is aimed by the path of the club', () => {
  const swung = (degrees: number, wrists = 0) => {
    const swing = golfSwing();
    let strike: Strike | undefined;
    const read = (at: number, speed: number) => {
      const phone = turn(0, 1, 0, degrees).multiply(through(at)).multiply(address);
      strike = swing.read(phone.multiply(roll(wrists)), speed, 1 / 60) ?? strike;
    };
    // Settle square to the target, then swing around a turned plane.
    for (let i = 0; i < 60; i++) swing.read(address, 0, 1 / 60);
    for (let at = 0; at > -200; at -= 6) read(at, 300);
    for (let at = -200; at < 60; at += 9) read(at, 700);
    return strike!.aim;
  };
  const straight = swung(0);
  assert.ok(Math.abs(swung(-8) - straight - 8) < 2.5, 'swung to the right');
  assert.ok(Math.abs(swung(8) - straight + 8) < 2.5, 'swung to the left');
  assert.ok(Math.abs(swung(0, 20) - straight) < 0.5, 'whatever the wrists do');
  assert.equal(swung(-60), 20, 'the worst miss stays playable');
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

void test('a wrongly drawn club does not change the shot', () => {
  const hit = (wrong: boolean) => {
    const { swing, move } = player(players[0]);
    move(-200);
    if (wrong) swing.draw(through(90).multiply(address), 1 / 60);
    return move(100, 25);
  };
  assert.deepEqual(hit(true), hit(false));
});

void test('a swing straight after settling is not drawn late', () => {
  const { swing, move, hold } = player(players[0]);
  move(-12);
  // Long enough to take a new stance, and no longer.
  hold(0.42);
  const drawn = swing.club.clone();
  move(-60);
  assert.ok(swing.club.angleTo(drawn) > (36 * Math.PI) / 180, 'the club moves with the phone');
});

void test('the gauge shows how far back the drawn club is', () => {
  const { swing, move } = player(players[1]);
  assert.ok(swing.back() < 0.1);
  move(-90);
  assert.ok(Math.abs(swing.back() - 90) < 1);
  move(-240);
  assert.ok(Math.abs(swing.back() - 240) < 1, 'past half a turn');
  move(60);
  assert.equal(swing.back(), 0, 'past the ball');
  // It follows the predicted club, not the readings.
  const ahead = player(players[0]);
  ahead.swing.draw(through(-40).multiply(address), 1 / 60);
  assert.ok(Math.abs(ahead.swing.back() - 40) < 1);
});

void test('holding still counts up until the club is live', () => {
  const { swing, move, hold } = player(players[0]);
  move(-20);
  swing.wait();
  assert.equal(swing.settled(), 0);
  hold(0.2);
  assert.ok(swing.waiting() && Math.abs(swing.settled() - 0.5) < 0.1);
  move(-22);
  assert.equal(swing.settled(), 0, 'moving starts it over');
  hold(0.45);
  assert.ok(!swing.waiting());
  assert.equal(swing.settled(), 1);
  // Away from the ball it takes longer.
  move(-90);
  swing.wait();
  hold(0.75);
  assert.ok(swing.waiting() && Math.abs(swing.settled() - 0.5) < 0.1);
});

void test('a left-handed swing is a right-handed one in a mirror', () => {
  const [right, left] = [golfSwing(), golfSwing()],
    strikes: (Strike | undefined)[] = [];
  // Pulled to one side, with the wrists rolled.
  const read = (degrees: number, speed: number) => {
    const phone = turn(0, 1, 0, degrees / 12)
      .multiply(through(degrees))
      .multiply(address)
      .multiply(roll(18));
    // What a phone in the other hand would report, and the way the club takes it.
    const other = mirror(phone.clone());
    strikes.push(right.read(phone, speed, 1 / 60));
    const strike = left.read(mirror(other), speed, 1 / 60);
    strikes.push(strike && mirrorStrike(strike));
  };
  for (let i = 0; i < 60; i++) read(0, 0);
  for (let i = 0; i <= 20; i++) read(-12 * i, 300);
  for (let i = 20; i >= -5; i--) read(-12 * i, 700);
  const [one, two, ...more] = strikes.filter((strike) => strike !== undefined);
  assert.equal(more.length, 0);
  assert.ok(Math.abs(one.aim) > 1);
  assert.deepEqual([two.aim, two.curve], [-one.aim, -one.curve]);
  assert.equal(two.backswing, one.backswing);
});

void test('a mirrored turn is the turn seen in a mirror', () => {
  const phone = turn(1, 2, 3, 70),
    way = new T.Vector3(0.3, -0.5, 0.8),
    flip = new T.Vector3(-1, 1, 1);
  const seen = way.clone().applyQuaternion(phone).multiply(flip),
    made = way.clone().multiply(flip).applyQuaternion(mirror(phone.clone()));
  assert.ok(seen.distanceTo(made) < 1e-9);
});
