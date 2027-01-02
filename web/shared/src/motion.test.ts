import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeMotion, encodeMotion, later, motionFrameLength, type Motion } from './motion.ts';

const motion: Motion = {
  sequence: 0x0102,
  time: 0x03040506,
  rotationRate: [1, -2, 3.5],
  acceleration: [0.25, 9.5, -4],
  orientation: [0, 0.5, -0.5, 1],
};

void test('a motion frame survives the trip', () => {
  assert.deepEqual(decodeMotion(encodeMotion(motion)), motion);
});

void test('a motion frame has the documented layout', () => {
  const bytes = Buffer.from(encodeMotion(motion));
  assert.equal(bytes.length, motionFrameLength);
  assert.equal(bytes.toString('hex', 0, 10), '0201060504030000803f');
  assert.equal(bytes.readFloatLE(18), 0.25);
  assert.equal(bytes.readFloatLE(42), 1);
});

void test('a second copy, or one that was overtaken, is not later', () => {
  assert.ok(later(8, 7));
  assert.ok(!later(7, 7));
  assert.ok(!later(6, 7));
  assert.ok(later(1, 0xfffe), 'numbers wrap');
  assert.ok(!later(0xfffe, 1));
});
