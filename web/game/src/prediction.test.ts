import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector } from 'shared/motion';
import * as T from 'three';
import { prediction } from './prediction.ts';

const x = new T.Vector3(1, 0, 0);
const about = (degrees: number) =>
  new T.Quaternion().setFromAxisAngle(x, T.MathUtils.degToRad(degrees));
const apart = (a: T.Quaternion, b: T.Quaternion) => T.MathUtils.radToDeg(a.angleTo(b));
// A phone whose clock reads 5000 when this page's reads 0.
const reading = (time: number, rate: number) => ({
  sequence: 0,
  time: time + 5000,
  rotationRate: [rate, 0, 0] as Vector,
  acceleration: [0, 0, 0] as Vector,
  orientation: [0, 0, 0, 1] as [number, number, number, number],
});
const frame = 1000 / 60;
// The screen shows a frame this long after it is drawn.
const lead = 20;

void test('nothing is drawn before a reading', () => {
  assert.equal(prediction().at(0), undefined);
});

void test('a steady turn is followed through a stall', () => {
  const phone = prediction();
  // 600° a second, with nothing arriving between 200 and 300 ms.
  const pose = (time: number) => about(0.6 * time);
  let next = 0;
  for (let now = 0; now < 500; now += frame) {
    for (; next <= now && !(now > 200 && now < 300); next += frame)
      phone.read(next > 200 && next < 300 ? now : next, pose(next), reading(next, 600));
    const wrong = apart(phone.at(now)!, pose(now + lead));
    assert.ok(wrong < 2, `${wrong}° out at ${now} ms`);
  }
});

void test('a swing that speeds up is not trailed', () => {
  const phone = prediction();
  // Speeding up by 10,000° a second, every second, as a golf downswing does.
  const pose = (time: number) => about(0.005 * time * time);
  for (let now = 0; now < 150; now += frame) {
    phone.read(now, pose(now), reading(now, 10 * now));
    const wrong = apart(phone.at(now)!, pose(now + lead));
    // The first reading cannot tell.
    assert.ok(wrong < 2.1, `${wrong}° out at ${now} ms`);
    if (now > 50) assert.ok(wrong < 0.8, `${wrong}° out at ${now} ms`);
  }
});

void test('speeding up is not carried through a stall', () => {
  const ahead = (before: number) => {
    const phone = prediction();
    phone.read(0, about(0), reading(0, before));
    phone.read(frame, about(0), reading(frame, 600));
    return apart(phone.at(frame + 80)!, about(0));
  };
  // Steady, then from a speed 200° a second slower: 12,000 for 30 ms at most.
  assert.ok(Math.abs(ahead(600) - 60) < 0.1);
  assert.ok(Math.abs(ahead(400) - 65.4) < 0.1);
});

void test('readings far apart or mistimed do not fling the pose', () => {
  const ahead = (gap: number) => {
    const phone = prediction();
    phone.read(0, about(0), reading(0, 0));
    phone.read(gap, about(0), reading(gap, 200));
    return apart(phone.at(gap)!, about(0));
  };
  assert.ok(Math.abs(ahead(100) - 4) < 0.1, 'only the steady turn');
  assert.ok(ahead(1) < 8.1);
  assert.ok(Math.abs(ahead(0) - 4) < 0.1);
});

void test('a reading that was overtaken is not drawn', () => {
  const phone = prediction();
  phone.read(0, about(0), reading(0, 0));
  phone.read(40, about(40), reading(40, 0));
  assert.ok(Math.abs(phone.read(41, about(20), reading(20, 0)) - 0.041) < 1e-3);
  assert.ok(apart(phone.at(50)!, about(40)) < 0.1);
});

void test('a wrong guess is eased away, not jumped', () => {
  const phone = prediction();
  phone.read(0, about(0), reading(0, 600));
  const before = phone.at(80)!.clone();
  // The phone had stopped at once.
  phone.read(90, about(0), reading(90, 0));
  const after = phone.at(80 + frame)!.clone();
  assert.ok(apart(before, about(0)) > 50);
  assert.ok(apart(after, before) < 35, 'no jump');
  for (let now = 100; now < 300; now += frame) phone.at(now);
  assert.ok(apart(phone.at(300)!, about(0)) < 1, 'ends at the reading');
});

void test('a lost phone stops turning', () => {
  const phone = prediction();
  phone.read(0, about(0), reading(0, 600));
  phone.at(0);
  const stopped = phone.at(1000)!.clone();
  assert.ok(apart(phone.at(5000)!, stopped) < 0.1);
  assert.ok(apart(stopped, about(0)) < 100);
});

void test('a late reading says how late it is', () => {
  const phone = prediction();
  assert.ok(Math.abs(phone.read(0, about(0), reading(0, 0)) - 0.02) < 1e-6);
  assert.ok(Math.abs(phone.read(120, about(0), reading(20, 0)) - 0.12) < 1e-3);
});

void test('a phone that slept is not late ever after', () => {
  const phone = prediction();
  phone.read(0, about(0), reading(0, 0));
  assert.ok(phone.read(60_000, about(0), reading(17, 600)) < 0.03);
  // Nor is its turn compared with the one before it slept.
  assert.ok(Math.abs(apart(phone.at(60_000)!, about(0)) - 12) < 0.1);
});

void test('a new phone brings its own clock', () => {
  const phone = prediction();
  phone.read(0, about(0), reading(0, 0));
  phone.reset();
  assert.equal(phone.at(10), undefined);
  assert.ok(Math.abs(phone.read(9000, about(0), reading(-4000, 600)) - 0.02) < 1e-6);
  assert.ok(Math.abs(apart(phone.at(9000)!, about(0)) - 12) < 0.1);
});
