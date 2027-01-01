import * as T from 'three';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fly, touch, type Ball } from '../ball.ts';
import { drawnRadius, fence, hit, pitches, radius, score, step, wallHeight } from './rules.ts';
import { batSwing } from './swing.ts';

void test('a perfect round rewards each sector and doubles the final pitch', () => {
  const results = pitches.map(({ target }, index) => hit(index, target * 0.1, 650).result);
  assert.deepEqual(
    results.map((r) => r.points),
    [2, 2, 2, 2, 2, 4],
  );
  const round = score(results);
  assert.equal(round.points, 14);
  assert.equal(round.homers, 6);
  assert.equal(round.longest, results[0].distance);
  assert.equal(hit(1, 0.1, 650).result.points, 1);
  assert.equal(hit(5, -0.1, 650).result.points, 2);
});

const atRest = (path: Float32Array) =>
  Math.hypot(
    path.at(-3)! - path.at(-6)!,
    path.at(-2)! - path.at(-5)!,
    path.at(-1)! - path.at(-4)!,
  ) < 0.001;
const struck = (speed: number, under = 0, error = 0) =>
  hit(0, error, speed, undefined, undefined, { y: 1, z: 0, under });
// Radians the ball turned in one step.
function turned(turns: Float32Array, i: number) {
  const [a, b] = [i, i + 1].map((at) => new T.Quaternion().fromArray(turns, 4 * at));
  return a.angleTo(b);
}

void test('contact alone does not score', () => {
  for (const [error, speed, call] of [
    [0.16, 600, 'Off the wall'],
    [0.14, 300, 'Short'],
    [-0.18, 400, 'Foul'],
    [0.23, 400, 'Miss'],
  ] as const) {
    const shot = hit(0, error, speed);
    assert.equal(shot.result.call, call);
    assert.equal(shot.result.points, 0);
    assert.equal(!!shot.flight, call !== 'Miss');
  }
});

void test('a faster swing always goes farther, and a moderate one can clear the wall', () => {
  let last = 0;
  for (let speed = 200; speed <= 1400; speed += 50) {
    const { distance } = struck(speed).result;
    assert.ok(distance > last, `${speed} went ${distance}`);
    last = distance;
  }
  assert.equal(struck(330).result.call, 'Short');
  assert.equal(struck(450).result.call, 'Home run');
});

void test('a ball struck at 100 mph and 28 degrees carries as a real one does', () => {
  const { distance } = struck(-430 * Math.log(1 - (44.704 - 7.6) / 50)).result;
  assert.ok(distance > 120 && distance < 130, `${distance}`);
});

void test('poor contact costs distance, and early costs the same as late', () => {
  for (const way of [-1, 1]) {
    let last = struck(715).result.distance;
    for (const off of [0.25, 0.5, 0.75, 1]) {
      const { distance } = struck(715, way * off).result;
      assert.ok(distance < last, `${way * off} went ${distance}`);
      last = distance;
    }
    last = struck(715).result.distance;
    for (const late of [0.05, 0.1, 0.15, 0.2]) {
      const { distance } = struck(715, 0, way * late).result;
      assert.ok(distance < last);
      assert.equal(distance, struck(715, 0, -way * late).result.distance);
      last = distance;
    }
  }
  assert.equal(struck(715, -0.8).result.call, 'Short');
});

void test('every ball comes down and rolls to a stop, without jumping', () => {
  for (const speed of [220, 500, 715, 1000])
    for (const error of [-0.2, -0.16, 0, 0.1])
      for (const under of [-1, -0.5, 0, 0.5, 1]) {
        const { path, landed, stopped } = struck(speed, under, error).flight!;
        const name = `${speed} ${error} ${under}`;
        assert.ok(Math.abs(path.at(-2)! - radius) < 1e-6, name);
        assert.ok(atRest(path), name);
        assert.ok(landed < stopped && stopped < 20, name);
        for (let i = 3; i < path.length; i += 3)
          assert.ok(
            Math.hypot(
              path[i] - path[i - 3],
              path[i + 1] - path[i - 2],
              path[i + 2] - path[i - 1],
            ) < 0.55,
            name,
          );
      }
});

void test('a ball that bounces over the wall is called as it does', () => {
  const { result, flight } = struck(715, 0.6);
  assert.equal(result.call, 'Bounced over');
  assert.equal(result.points, 0);
  assert.ok(result.distance < 100);
  assert.equal(flight!.margin, undefined);
  const { path, called, landed } = flight!;
  assert.ok(called > landed);
  const at = 3 * Math.round(called / step);
  assert.ok(Math.hypot(path[at], path[at + 2]) > fence);
  assert.ok(path[at + 1] > wallHeight);
});

void test('a ball off the wall drops back before it has landed', () => {
  const { result, flight } = struck(600, 0, 0.16);
  const { path, called, landed, margin } = flight!;
  assert.equal(result.call, 'Off the wall');
  assert.ok(margin! < 0);
  assert.ok(called < landed);
  const at = 3 * Math.round(landed / step);
  assert.ok(Math.abs(path[at + 1] - radius) < 1e-6);
  for (let i = 0; i < path.length; i += 3) assert.ok(Math.hypot(path[i], path[i + 2]) < fence);
  // It would have carried past the wall.
  assert.ok(result.distance >= fence);
});

// The field is level up to the wall.
const beyond = (height: number) => (x: number, z: number) =>
  Math.hypot(x, z) > fence ? height : 0;

void test('a ball beyond the fence bounces on the bank or splashes at sea level', () => {
  const sea = () => -2;
  const shot = hit(0, 0, 650, beyond(5), sea),
    bank = shot.flight!,
    bay = hit(0, 0, 650, beyond(-10), sea);
  assert.ok(Math.abs(bank.path.at(-2)! - 5 - radius) < 1e-5);
  assert.equal(bank.wet, false);
  assert.ok(atRest(bank.path));
  let top = 0;
  for (let i = Math.round(bank.landed / step); i < bank.path.length / 3; i++)
    top = Math.max(top, bank.path[3 * i + 1]);
  assert.ok(top > 6, 'it bounces');
  assert.equal(bay.flight!.path.at(-2), -2);
  assert.equal(bay.flight!.wet, true);
  assert.equal(bay.flight!.stopped, bay.flight!.landed);
  // The distance is how far it carried, whatever it came down on.
  assert.equal(shot.result.distance, bay.result.distance);
  assert.equal(shot.result.distance, struck(650).result.distance);
});

void test('a ball rolls on down a bank, and stays on a gentle one', () => {
  const slope = (rise: number) => (x: number, z: number) =>
    rise * Math.max(0, Math.hypot(x, z) - fence);
  const end = (rise: number) => {
    const { path } = hit(0, 0, 650, slope(rise)).flight!;
    assert.ok(atRest(path));
    return Math.hypot(path.at(-3)!, path.at(-1)!);
  };
  assert.ok(end(-0.2) > end(0));
  assert.ok(end(0) > end(0.2));
});

void test('backspin holds a ball up and topspin pulls it down', () => {
  const drop = (spin: number) => {
    const b = still();
    b.vz = -40;
    b.sx = spin;
    fly(b, 0.0174, { drag: () => 0.35, lift: () => 0.2 }, step);
    return b.vy;
  };
  assert.ok(drop(8) > drop(0));
  assert.ok(drop(-8) < drop(0));
});

function still(): Ball {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
}
void test('a bounce never adds energy', () => {
  const surface = { bounce: 0.55, soft: 0.012, grip: 0.45, drag: 2 };
  // A solid ball holds 2/5 as much in its spin as in the same speed.
  const energy = (b: Ball) =>
    b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + 0.4 * (b.sx ** 2 + b.sy ** 2 + b.sz ** 2);
  for (const down of [0.1, 0.7, 5, 20, 45])
    for (const along of [0, 3, 40])
      for (const spin of [-20, -3, 0, 3, 20])
        for (const lean of [0, 0.3, 1.2]) {
          const b = still();
          b.vy = -down;
          b.vz = -along;
          b.sx = spin;
          b.sz = 1;
          const before = energy(b);
          touch(b, { x: 0, y: Math.cos(lean), z: Math.sin(lean) }, surface, step);
          assert.ok(energy(b) <= before + 1e-9, `${down} ${along} ${spin} ${lean}`);
        }
});

void test('the ball spins backward in the air, rolls with its speed, and stops with it', () => {
  const { path, turns, landed, stopped } = struck(200).flight!;
  const last = Math.round(stopped / step);
  assert.equal(turns.length / 4, path.length / 3);
  // About +x for backspin on the way to center field, and about -x once it rolls.
  const sense = (i: number) => {
    const [a, b] = [i, i + 1].map((at) => new T.Quaternion().fromArray(turns, 4 * at));
    return Math.sign(b.multiply(a.invert()).x);
  };
  assert.equal(sense(0), 1);
  assert.equal(sense(last - 60), -1);
  const air = turned(turns, 0);
  assert.ok(Math.abs(turned(turns, Math.round(landed / step) - 2) - air) < 1e-3);
  for (let i = last - 90; i < last - 10; i++) {
    const moved = Math.hypot(path[3 * i + 3] - path[3 * i], path[3 * i + 5] - path[3 * i + 2]);
    assert.ok(Math.abs(turned(turns, i) - moved / drawnRadius) < 2e-3);
  }
  assert.ok(turned(turns, last - 1) < 1e-3);
});

const yaw = new T.Vector3(0, 1, 0),
  forward = new T.Vector3(0, 0, 1);
function pose(degrees: number, lift = 0, roll = 0) {
  return new T.Quaternion()
    .setFromAxisAngle(yaw, (degrees * Math.PI) / 180)
    .multiply(new T.Quaternion().setFromAxisAngle(forward, lift - Math.PI / 2))
    .multiply(new T.Quaternion().setFromAxisAngle(yaw, roll));
}

void test('the drawn barrel follows the phone from any heading and grip', () => {
  const swing = batSwing(),
    bat = new T.Object3D();
  swing.calibrate(pose(78, 0, 1.3));
  swing.draw(pose(33, 0, 1.3), bat);
  const axis = new T.Vector3(0, 1, 0).applyQuaternion(bat.quaternion);
  assert.ok(axis.distanceTo(new T.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2)) < 1e-6);
  assert.ok(bat.position.z > 0);
});

// Radians a real swing points the barrel down.
const natural = -0.35;
function drive(rate: number, lift = natural, offset = 0) {
  const swing = batSwing();
  swing.calibrate(pose(0));
  for (let i = -10; i < 11; i++) {
    const t = (i + 0.5) / rate;
    const contact = swing.read(
      pose(Math.max(-90, Math.min(90, t * 640)), lift),
      1000 + t * 1000,
      t + offset,
      1.25,
      640,
    );
    if (contact) return contact;
  }
}

void test('a fast barrel meets the pitch even between readings', () => {
  for (const rate of [30, 60, 120]) {
    const contact = drive(rate)!;
    assert.ok(Math.abs(contact.error) < 0.006);
    assert.ok(contact.speed > 580);
    const shot = hit(0, contact.error, contact.speed, undefined, undefined, contact);
    assert.equal(shot.result.points, 2);
    assert.ok(Math.abs(shot.flight!.path[2] - contact.z) < 1e-6);
  }
  assert.ok(drive(60, natural, -0.1)!.error < -0.06);
  assert.ok(drive(60, natural, 0.1)!.error > 0.06);
});
void test('high, low, late, stationary and interrupted swings miss', () => {
  assert.equal(drive(60, 0.9), undefined);
  assert.equal(drive(60, -1.3), undefined);
  assert.equal(drive(60, natural, 0.4), undefined);
  const swing = batSwing();
  swing.calibrate(pose(0));
  swing.read(pose(-55), 0, -0.2, 1, 600);
  assert.equal(swing.read(pose(0), 200, 0, 1, 600), undefined);
  assert.equal(swing.read(pose(0, 0, 2), 216, 0.016, 1, 600), undefined);
});

void test('a missed pitch reports which way to adjust', () => {
  for (const [lift, speed, reason] of [
    [0.9, 600, 'Too high'],
    [-1.2, 600, 'Too low'],
    [0, 215, 'Too slow'],
  ] as const) {
    const swing = batSwing();
    swing.calibrate(pose(0));
    for (let i = -12; i <= 12; i++)
      assert.equal(
        swing.read(pose((i * speed) / 60, lift), 1000 + (i * 1000) / 60, i / 60, 1.25, speed),
        undefined,
      );
    assert.equal(swing.feedback(), reason);
  }
});

void test('a left-handed batter pulls the other way', () => {
  for (const error of [-0.12, 0.05]) {
    const right = hit(0, error, 650),
      left = hit(0, error, 650, undefined, undefined, undefined, true);
    // Where each first comes down.
    const side = ({ flight }: typeof left) => flight!.path[3 * Math.round(flight!.landed / step)];
    assert.ok(Math.abs(side(right)) > 5);
    assert.ok(Math.abs(side(left) + side(right)) < 0.01);
  }
});
