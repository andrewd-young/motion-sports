import assert from 'node:assert/strict';
import { test } from 'node:test';
import { radius, surfaceAt } from '../golfFlight.ts';
import { golfRound } from '../golfRound.ts';
import horseshoeBay from './horseshoeBay.ts';
import valley from './valley.ts';

const full = { backswing: 240, speed: 700, aim: 0, curve: 0 };

// The usual breeze, as the average of the one in wind.ts.
const breeze = () => [3.2, -1.85] as const;
const start = ({ venue, tee: [x, z], pin, routes }: typeof horseshoeBay, wind?: typeof breeze) =>
  golfRound(venue, [x, venue.height(x, z) + 0.04 + radius, z], pin, routes, wind);

// Usual full swings, as the game aims them, stay dry and in bounds and end on short grass.
for (const hole of [valley, horseshoeBay])
  void test(`${hole.name} can be played in usual full swings`, () => {
    const round = start(hole),
      shots = (hole.routes?.[0].via.length ?? 0) + 1;
    for (let shot = 1; shot <= shots; shot++) {
      assert.equal(round.play(full).result, 'lies', `shot ${shot}`);
      const [x, , z] = round.stance().at,
        lie = surfaceAt(hole.venue, x, z).name;
      assert.ok(lie === 'Green' || lie === 'Fairway', `shot ${shot}: ${lie}`);
    }
    assert.ok(round.stance().toPin < 16, `${round.stance().toPin} m left`);
  });

void test('a weak drive around the bay still leaves a shot at the pin', () => {
  for (const speed of [587, 620, 660]) {
    const round = start(horseshoeBay, breeze);
    assert.equal(round.play({ ...full, speed }).result, 'lies');
    const { toTarget, toPin } = round.stance();
    assert.equal(toTarget, toPin, `${speed}`);
  }
});

void test('only a strong drive carries the bay to the green', () => {
  const over = (speed: number) => {
    const round = start(horseshoeBay, breeze);
    round.turn(1);
    const { result } = round.play({ ...full, speed }),
      [x, , z] = round.stance().at;
    return result === 'lies' ? surfaceAt(horseshoeBay.venue, x, z).name : result;
  };
  assert.equal(over(620), 'water');
  assert.notEqual(over(700), 'Green');
  for (const speed of [740, 770]) assert.equal(over(speed), 'Green', `${speed}`);
});

void test('a drive past the bend leaves only the pin to aim for', () => {
  for (const aim of [-10, -5, 0, 5, 10]) {
    const round = start(horseshoeBay);
    assert.equal(round.play({ ...full, speed: 900, aim }).result, 'lies');
    assert.equal(round.stance().toTarget, round.stance().toPin, `aim ${aim}`);
  }
});

void test('trees in play stand in the rough', () => {
  for (const { name, venue } of [valley, horseshoeBay])
    for (const { x, z } of venue.trees) {
      const [mown, putting, sand] = venue.surfaces(x, z);
      assert.ok(Math.min(mown, putting, sand) > 2, `${name}: ${x}, ${z}`);
    }
});

void test('the bay is wet, and its tee, green and fairway are dry', () => {
  const { venue, tee, pin, routes } = horseshoeBay,
    { level } = venue.water!;
  assert.ok(venue.height(-2, -30) < level - 2);
  assert.ok(venue.height(0, 200) < level);
  for (const [x, z] of [tee, pin, ...routes![0].via]) assert.ok(venue.height(x, z) > level + 2);
});
