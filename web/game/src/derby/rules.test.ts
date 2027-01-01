import * as T from 'three';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hit, pitches, score } from './rules.ts';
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

void test('contact alone does not score', () => {
  for (const [error, call] of [
    [0.1, 'Off the wall'],
    [0.14, 'Short'],
    [-0.18, 'Foul'],
    [0.23, 'Miss'],
  ] as const) {
    const shot = hit(0, error, 400);
    assert.equal(shot.result.call, call);
    assert.equal(shot.result.points, 0);
    assert.equal(!!shot.flight, call !== 'Miss');
  }
});

void test('a ball that bounces over the wall is not a home run', () => {
  const { result, flight } = hit(0, 0.12, 335, undefined, undefined, { y: 1, z: 0, under: 0.4 });
  assert.equal(result.call, 'Bounced over');
  assert.equal(result.points, 0);
  assert.ok(result.distance < 100);
  assert.equal(flight!.margin, undefined);
  assert.ok(flight!.path.at(-2)! <= 0);
});

void test('a shot beyond the fence lands on the bank or splashes at sea level', () => {
  const bank = hit(
    0,
    0,
    650,
    () => 5,
    () => -2,
  ).flight!;
  const bay = hit(
    0,
    0,
    650,
    () => -10,
    () => -2,
  ).flight!;
  assert.equal(bank.path.at(-2), 5);
  assert.equal(bank.wet, false);
  assert.equal(bay.path.at(-2), -2);
  assert.equal(bay.wet, true);
  assert.ok(bank.stopped < bay.stopped);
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

function drive(rate: number, lift = 0, offset = 0) {
  const swing = batSwing();
  swing.calibrate(pose(0));
  for (let i = -10; i < 11; i++) {
    const t = (i + 0.5) / rate;
    const contact = swing.read(
      pose(Math.max(-90, Math.min(90, t * 600)), lift),
      1000 + t * 1000,
      t + offset,
      1.25,
      600,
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
  assert.ok(drive(60, 0, -0.1)!.error < -0.06);
  assert.ok(drive(60, 0, 0.1)!.error > 0.06);
});
void test('high, low, late, stationary and interrupted swings miss', () => {
  assert.equal(drive(60, 0.7), undefined);
  assert.equal(drive(60, -0.7), undefined);
  assert.equal(drive(60, 0, 0.4), undefined);
  const swing = batSwing();
  swing.calibrate(pose(0));
  swing.read(pose(-55), 0, -0.2, 1, 600);
  assert.equal(swing.read(pose(0), 200, 0, 1, 600), undefined);
  assert.equal(swing.read(pose(0, 0, 2), 216, 0.016, 1, 600), undefined);
});

void test('a missed pitch reports which way to adjust', () => {
  for (const [lift, speed, reason] of [
    [0.7, 600, 'Too high'],
    [-0.7, 600, 'Too low'],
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
