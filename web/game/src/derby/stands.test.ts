import assert from 'node:assert/strict';
import { test } from 'node:test';
import { random } from '../graphics/random.ts';
import { hit, step } from './rules.ts';
import { benchTop, caught, fillSeats, rows, stands } from './stands.ts';

const seats = fillSeats(() => 0, random('test'));
// A hit toward so many degrees from center field.
const toward = (degrees: number, speed: number, under = 0) =>
  hit(0, degrees / 265, speed, (x, z) => Math.max(0, benchTop(x, z)), undefined, {
    y: 1,
    z: 0,
    under,
  });

void test('every seat is on a bench, and the field has none', () => {
  for (const [x, y, z] of seats) assert.ok(Math.abs(benchTop(x, z) - y) < 1e-9, `${x}, ${z}`);
  for (const [x, z] of [
    [0, 0],
    [0, -105],
    [60, -60],
    [-71, -71],
  ])
    assert.equal(benchTop(x, z), -Infinity);
});

void test('fans catch balls in both stands on both sides, without changing the score', () => {
  const where = new Set<string>();
  for (let degrees = -56; degrees <= 56; degrees += 1)
    for (const speed of [430, 560, 750])
      for (const under of [-0.5, 0, 0.4]) {
        const { flight, result } = toward(degrees, speed, under);
        if (!flight) continue;
        const shot = caught(flight, seats);
        if (!shot.catch) continue;
        const { seat, at } = shot.catch,
          [x, y, z] = seats[seat];
        assert.ok(Math.hypot(at[0] - x, at[2] - z) < 0.8 && at[1] > y, `${degrees}`);
        assert.deepEqual([...shot.path.slice(-3)], [...at]);
        assert.ok(Math.abs((shot.path.length / 3 - 1) * step - shot.stopped) < 1e-9);
        assert.ok(shot.called <= shot.stopped);
        assert.ok(
          result.call === 'Home run' || result.call === 'Foul' || result.call === 'Bounced over',
        );
        where.add(`${Math.sign(x)} ${result.call}`);
      }
  for (const each of ['-1 Home run', '1 Home run', '-1 Foul', '1 Foul'])
    assert.ok(where.has(each), each);
});

void test('a ball does not go through a bench', () => {
  let met = 0;
  for (const side of [-1, 1])
    for (const stand of stands)
      for (const speed of [430, 500, 560, 650, 750]) {
        const { flight } = toward((side * stand * 180) / Math.PI, speed);
        const { path } = flight!;
        for (let i = 0; i < path.length; i += 3) {
          const top = benchTop(path[i], path[i + 2]);
          if (top > 0) met++;
          assert.ok(path[i + 1] > top - 0.01, `${path[i + 1]} under ${top}`);
        }
      }
  assert.ok(met > 100 && rows.length === 10);
});
