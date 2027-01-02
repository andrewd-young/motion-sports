import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { decodeMotion, type Motion } from 'shared/motion';
import * as T from 'three';
import { hit } from './derby/rules.ts';
import { batSwing } from './derby/swing.ts';
import { batPose, level, load, swings } from './derby/testSwings.ts';
import { testSwing } from './testSwing.ts';
import { upright } from './upright.ts';
import { golfSwing, type Strike } from './venues/golfSwing.ts';
import { clubPose, strokeKeys, strokes } from './venues/golfTestSwings.ts';

// A clock to step through, and the phone as the game would see it.
function setUp(t: TestContext, pose: Parameters<typeof testSwing>[1]) {
  let now = 1000;
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.method(performance, 'now', () => now);
  const phone = new T.Quaternion(),
    got: (Motion | undefined)[] = [];
  let take: (motion: Motion) => void = () => undefined;
  const swing = testSwing((frame) => {
    const motion = frame && decodeMotion(frame);
    got.push(motion);
    if (!motion) return;
    phone.fromArray(motion.orientation).premultiply(upright);
    take(motion);
  }, pose);
  return {
    swing,
    phone,
    got,
    onReading: (next: typeof take) => {
      take = next;
    },
    wait: (seconds: number) => {
      for (const end = now + 1000 * seconds; now < end; t.mock.timers.tick(4)) now += 4;
    },
    now: () => now,
  };
}

function bat(t: TestContext, index: number, late = 0) {
  const { swing, phone, onReading, wait, now } = setUp(t, batPose),
    { keys, reach } = swings[index],
    hitter = batSwing();
  swing.play(level);
  hitter.calibrate(phone);
  wait(0.5);
  swing.play(load);
  wait(1.2);
  // When the ball is over the plate, for a press this many seconds late.
  const plate = now() + 1000 * (reach - late);
  let contact: ReturnType<typeof hitter.read>;
  onReading((m) => {
    contact ??= hitter.read(
      phone,
      m.time,
      (m.time - plate) / 1000,
      1.25,
      Math.hypot(...m.rotationRate),
    );
  });
  swing.play(keys);
  wait(1);
  return contact;
}

void test('a test swing of the bat reaches the plate when it says it will', (t) => {
  for (const i of [0, 1]) {
    const contact = bat(t, i);
    assert.ok(contact, swings[i].name);
    assert.ok(Math.abs(contact.error) < 0.02, `${swings[i].name} ${contact.error}`);
    assert.equal(
      hit(0, contact.error, contact.speed, undefined, undefined, contact).result.timing,
      'Center field',
    );
    t.mock.reset();
  }
});

void test('pressing early or late is early or late by as much', (t) => {
  for (const late of [-0.08, 0.08]) {
    const contact = bat(t, 0, late);
    assert.ok(contact);
    assert.ok(Math.abs(contact.error - late) < 0.03, `${late} ${contact.error}`);
    t.mock.reset();
  }
});

void test('each test swing of the bat is what its name says', (t) => {
  const contacts = swings.map((_, i) => {
    const contact = bat(t, i);
    t.mock.reset();
    assert.ok(contact, swings[i].name);
    return contact;
  });
  const [full, easy, under, over] = contacts;
  assert.ok(easy.speed < 0.6 * full.speed);
  assert.ok(under.under > full.under + 0.3);
  assert.ok(over.under < full.under - 0.3);
});

function stroke(t: TestContext, keys: ReturnType<typeof strokeKeys>, putt = false) {
  const { swing, phone, onReading, wait } = setUp(t, clubPose),
    club = golfSwing();
  const strikes: Strike[] = [];
  let last = 0;
  club.putt(putt);
  club.wait();
  onReading((m) => {
    const strike = club.read(phone, Math.hypot(...m.rotationRate), last && (m.time - last) / 1000);
    last = m.time;
    if (strike) strikes.push(strike);
  });
  swing.play(keys);
  wait(5);
  assert.equal(strikes.length, 1);
  return strikes[0];
}

void test('each test swing of a club is what its name says', (t) => {
  const [straight, hook, slice, half] = strokes.map(({ keys }) => {
    const strike = stroke(t, keys);
    t.mock.reset();
    return strike;
  });
  assert.ok(Math.abs(straight.aim) < 2 && straight.curve === 0);
  assert.ok(Math.abs(straight.speed - 700) < 50 && straight.backswing > 190);
  assert.ok(hook.curve < -8 && slice.curve > 8);
  assert.ok(half.backswing < 140 && half.speed < 580);
});

void test('a test putt strikes once at the pace asked for', (t) => {
  for (const [back, pace] of [
    [8, 30],
    [8, 35],
    [15, 60],
    [36, 150],
  ]) {
    const { backswing, speed, aim } = stroke(t, strokeKeys(back, pace), true);
    assert.ok(Math.abs(backswing - back) < 1.5, `${back}: ${backswing}`);
    assert.ok(Math.abs(speed - pace) < 0.1 * pace, `${pace}: ${speed}`);
    assert.ok(Math.abs(aim) < 3, `${aim}`);
    t.mock.reset();
  }
});

void test('stopping hands back to the phone once, and sends nothing more', (t) => {
  const { swing, got, wait } = setUp(t, batPose);
  swing.play(level);
  wait(0.2);
  swing.stop();
  swing.stop();
  wait(0.2);
  assert.equal(got.filter((motion) => !motion).length, 1);
  assert.equal(got[got.length - 1], undefined);
  assert.ok(got.length > 10 && got.length < 16, `${got.length}`);
});
