import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepAside, type Danger, type Spot } from './stepAside.ts';

const row = Array.from({ length: 12 }, (_, i): Spot => [i, 0]),
  anywhere = () => true;
const away = ([x, z]: Spot, danger: Danger) => Math.hypot(x - danger.x, z - danger.z);

void test('only those in danger move, to a free place clear of it', () => {
  const danger = { x: 5, z: 0, radius: 2.2, time: 3 };
  const moves = stepAside(row, [danger], anywhere);
  moves.forEach(({ to, by }, i) => {
    const near = Math.abs(i - 5) < 2.2;
    assert.equal(by, near ? 3 : Infinity);
    if (!near) assert.deepEqual(to, row[i]);
    assert.ok(away(to, danger) >= 2.2);
    for (const other of moves.slice(0, i))
      assert.ok(Math.hypot(other.to[0] - to[0], other.to[1] - to[1]) >= 0.75);
  });
});

void test('nobody steps where they cannot stand, even if that leaves them in the way', () => {
  const danger = { x: 5, z: 0, radius: 2, time: 1 };
  for (const { to } of stepAside(row, [danger], (_, z) => z > 0)) assert.ok(to[1] >= 0);
  const stuck = stepAside(row, [danger], () => false);
  assert.deepEqual(
    stuck.map(({ to }) => to),
    row,
  );
});

void test('they go home once it is safe, and not before', () => {
  const danger = { x: 5, z: 0, radius: 2, time: 1 };
  const parted = stepAside(row, [danger], anywhere).map(({ to }) => to);
  const where = (dangers: Danger[], homes?: Spot[]) =>
    stepAside(parted, dangers, anywhere, homes).map(({ to }) => to);
  assert.deepEqual(where([]), parted);
  assert.deepEqual(where([danger], row), parted);
  assert.deepEqual(where([], row), row);
});
