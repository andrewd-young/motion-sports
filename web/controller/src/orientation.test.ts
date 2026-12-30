import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, toQuaternion } from './orientation.ts';

const s = Math.SQRT1_2;
const cases: [string, [number, number, number], number[]][] = [
  ['flat on a table', [0, 0, 0], [0, 0, 0, 1]],
  ['turned left on the table', [90, 0, 0], [0, 0, s, s]],
  ['standing upright', [0, 90, 0], [s, 0, 0, s]],
  ['resting on its right edge', [0, 0, 90], [0, s, 0, s]],
  // The top edge pointed north, then turned with the phone to face west.
  ['upright and turned left', [90, 90, 0], [0.5, 0.5, 0.5, 0.5]],
];
for (const [name, [alpha, beta, gamma], expected] of cases)
  void test(name, () => {
    toQuaternion(alpha, beta, gamma).forEach((value, i) => {
      assert.ok(Math.abs(value - expected[i]!) < 1e-9, `${i}: ${value} is not ${expected[i]}`);
    });
  });

void test("a pose is carried onward about the phone's own axes", () => {
  // Upright, then half a second at 180° a second about its long edge.
  const turned = advance(toQuaternion(0, 90, 0), [0, 180, 0], 0.5);
  toQuaternion(90, 90, 0).forEach((value, i) => {
    assert.ok(Math.abs(value - turned[i]!) < 1e-9, `${i}: ${turned[i]} is not ${value}`);
  });
  assert.deepEqual(advance([0, 0, 0, 1], [0, 0, 0], 0.5), [0, 0, 0, 1]);
});
