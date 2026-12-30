import assert from 'node:assert/strict';
import { test } from 'node:test';
import { radius, surfaceAt } from '../golfFlight.ts';
import { golfRound } from '../golfRound.ts';
import horseshoeBay from './horseshoeBay.ts';
import valley from './valley.ts';

const full = { backswing: 240, speed: 700, aim: 0, curve: 0 };

// Full swings, as the game aims them, stay dry and in bounds and end on short grass.
for (const { name, venue, tee, pin, routes } of [valley, horseshoeBay])
  void test(`${name} can be played every way it offers`, () => {
    const [x, z] = tee;
    for (let way = 0; way < (routes?.length ?? 1); way++) {
      const round = golfRound(venue, [x, venue.height(x, z) + 0.04 + radius, z], pin, routes);
      for (let i = 0; i < way; i++) round.turn(1);
      const shots = (routes?.[way].via.length ?? 0) + 1;
      for (let shot = 1; shot <= shots; shot++) {
        assert.equal(round.play(full).result, 'lies', `way ${way}, shot ${shot}`);
        const [bx, , bz] = round.stance().at,
          lie = surfaceAt(venue, bx, bz).name;
        assert.ok(lie === 'Green' || lie === 'Fairway', `way ${way}, shot ${shot}: ${lie}`);
      }
      assert.ok(round.stance().toPin < 16, `way ${way}: ${round.stance().toPin} m left`);
    }
  });

void test('a drive past the bend leaves only the pin to aim for', () => {
  const { venue, tee, pin, routes } = horseshoeBay,
    [x, z] = tee;
  for (const aim of [-10, -5, 0, 5, 10]) {
    const round = golfRound(venue, [x, venue.height(x, z) + 0.04 + radius, z], pin, routes);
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
