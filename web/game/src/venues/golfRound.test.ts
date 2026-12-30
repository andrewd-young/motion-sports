import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fly, putter, radius, type Ground } from './golfFlight.ts';
import { golfRound, readPutt, scoreName } from './golfRound.ts';

// Level ground: a green around the hole, fairway to its left, rough to its
// right and woods past that.
const ground = (height: Ground['height'] = () => 0): Ground => ({
  height,
  surfaces: (x, z) => [x, Math.hypot(x, z) - 10, Math.hypot(x, z - 60) - 5, 4 - x],
});
const hole = [0, 0] as const;
const from = (x: number, z: number, land = ground()) =>
  golfRound(land, [x, land.height(x, z) + radius, z], hole);
const full = { backswing: 240, speed: 700, aim: 0, curve: 0 };

void test('the club suits the distance and a full swing reaches the green', () => {
  let last = 0;
  for (const distance of [55, 75, 90, 105, 120, 135, 147]) {
    const round = from(-1, distance),
      { club, full: far } = round.stance();
    assert.ok(club.speed > last, `${distance} m with a ${club.name}`);
    assert.ok(Math.abs(far - distance) < 8);
    last = club.speed;
    const [x, , z] = round.play(full).shot.path.subarray(-3);
    assert.ok(Math.hypot(x, z) < 10, `finished at ${x}, ${z} from ${distance}`);
  }
  assert.equal(from(-1, 5).stance().club, putter);
});

void test('play turns back to the pin after going past it', () => {
  const round = from(-3, -80);
  round.play(full);
  assert.ok(round.stance().toPin < 15);
});

void test('rough and sand take distance off', () => {
  const [fairway, rough, sand] = [from(-6, 60), from(6, 60), from(0, 60)].map((r) => r.stance());
  assert.deepEqual(
    [fairway, rough, sand].map(({ lie }) => lie.name),
    ['Fairway', 'Rough', 'Sand'],
  );
  assert.equal(fairway.share, 1);
  assert.ok(rough.share < 0.85 && sand.share < rough.share - 0.1);
});

void test('a ball lost in the woods costs a stroke and is played again', () => {
  const round = from(3, 130),
    before = round.stance();
  // A slice far enough to the right to finish in the trees.
  const { result } = round.play({ ...full, curve: 30 });
  assert.equal(result, 'lost');
  assert.equal(round.strokes(), 2);
  assert.deepEqual(round.stance(), before);
});

void test('a good putt drops on a slope, and ends the hole', () => {
  for (const land of [ground(), ground((x) => 0.03 * x), ground((_, z) => 0.02 * z)])
    for (const [x, z] of [
      [-2, 1],
      [4, 5],
      [-1, -8],
    ]) {
      const round = from(x, z, land);
      const { result } = round.play({
        backswing: 60,
        speed: round.stance().full,
        aim: 0,
        curve: 0,
      });
      assert.equal(result, 'holed', `from ${x}, ${z}`);
      assert.ok(round.holed());
      assert.equal(round.strokes(), 1);
      round.restart();
      assert.ok(!round.holed() && round.strokes() === 0);
    }
});

void test('a firmer putt takes a straighter line', () => {
  const land = ground((x) => 0.03 * x),
    at = [0, radius, 6] as const;
  const gentle = readPutt(land, at, hole),
    speed = gentle.speed * 1.1,
    firm = readPutt(land, at, hole, { speed, heading: gentle.heading });
  assert.ok(gentle.heading > firm.heading && firm.heading > 0, 'both aim up the slope');
  assert.ok(fly(land, at, { speed, loft: 0, spin: 0, tilt: 0 }, firm.heading, hole).holed);
});

void test('the ball starts the way the club was swung', () => {
  const end = (aim: number) =>
    from(-1, 135)
      .play({ ...full, aim })
      .shot.path.at(-3)!;
  assert.ok(end(5) > end(0) + 4 && end(-5) < end(0) - 4);
  // A little off line only costs a putt that has far to go.
  const putt = (distance: number, aim: number) => {
    const round = from(-0.01, distance);
    return round.play({ ...full, speed: round.stance().full, aim }).result;
  };
  assert.equal(putt(1, 4), 'holed');
  assert.equal(putt(8, 4), 'lies');
});

void test('scores have their names', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 8].map((strokes) => scoreName(strokes, 3)),
    ['Hole in one', 'Birdie', 'Par', 'Bogey', 'Double bogey', '5 over par'],
  );
});

void test('water costs a stroke and is played again from the same place', () => {
  // A pond 2 m deep across the way to the hole.
  const pond: Ground = {
    ...ground((_, z) => (z > 40 && z < 110 ? -2 : 0)),
    water: { level: -0.5, look: 'sea' },
  };
  const round = from(-1, 130, pond),
    before = round.stance();
  const { shot, result } = round.play({ ...full, backswing: 60 });
  assert.ok(shot.wet);
  assert.equal(result, 'water');
  assert.equal(round.strokes(), 2);
  assert.deepEqual(round.stance(), before);
  assert.equal(round.play(full).result, 'lies');
});

void test('a route is followed from point to point, and can be changed', () => {
  const land = ground(),
    corner = [-100, 0] as const;
  const round = golfRound(land, [-100, radius, 130], hole, [
    { name: 'Around', via: [corner] },
    { name: 'Across', via: [] },
  ]);
  assert.ok(Math.abs(round.stance().heading) < 0.01);
  assert.equal(round.stance().route, 'Around');
  assert.ok(Math.abs(round.stance().toTarget - 130) < 0.1);
  round.turn(1);
  assert.ok(round.stance().heading > 0.5);
  assert.equal(round.stance().toTarget, round.stance().toPin);
  round.turn(1);
  // Near the corner only the pin is left to aim for.
  round.play(full);
  assert.equal(round.stance().toTarget, round.stance().toPin);
  assert.equal(round.stance().route, undefined);
});
