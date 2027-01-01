import assert from 'node:assert/strict';
import { test } from 'node:test';
import { radius, surfaceAt } from '../golfFlight.ts';
import { golfRound, sizeFor, usual } from '../golfRound.ts';
import { everyHole } from './every.ts';
import horseshoeBay from './horseshoeBay.ts';

const holes = await everyHole();
const full = { backswing: 240, speed: 700, aim: 0, curve: 0 };

// The usual breeze, as the average of the one in wind.ts.
const breeze = () => [3.2, -1.85] as const;
const start = (
  { venue, tee: [x, z], pin, routes, hazard, bounds, drop }: typeof horseshoeBay,
  wind?: typeof breeze,
) =>
  golfRound(
    venue,
    [x, venue.height(x, z) + 0.04 + radius, z],
    pin,
    routes,
    wind,
    hazard,
    bounds,
    drop,
  );

// Usual swings of the size and club the game suggests, along every route or else at the
// pin, stay dry and in bounds and end on short grass, with the breeze or without.
for (const hole of holes)
  (hole.routes ?? [{ name: 'at the pin', via: [] }]).forEach(({ name, via }, route) => {
    for (const wind of [undefined, breeze])
      void test(`${hole.name}, ${name}, plays in usual swings${wind ? ' in the breeze' : ''}`, () => {
        const round = start(hole, wind);
        // The hole starts aimed at the pin, with these ways after that.
        if (hole.routes) for (let i = 0; i <= route; i++) round.turn(1);
        for (let shot = 1; shot <= via.length + 1; shot++) {
          const { meant, club, lie: from } = round.stance();
          const swing = { ...full, ...usual(sizeFor(meant, club, from.power)) };
          assert.equal(round.play(swing).result, 'lies', `shot ${shot}`);
          const [x, , z] = round.stance().at,
            lie = surfaceAt(hole.venue, x, z).name;
          assert.ok(lie === 'Green' || lie === 'Fairway', `shot ${shot}: ${lie} at ${x}, ${z}`);
        }
        // The game allows for a drop but not for the breeze, which has longest to work on it.
        assert.ok(round.stance().toPin < 25, `${round.stance().toPin} m left`);
      });
  });

void test('a weak drive around the bay still leaves a shot at the pin', () => {
  for (const speed of [587, 620, 660]) {
    const round = start(horseshoeBay, breeze);
    round.turn(1);
    assert.equal(round.play({ ...full, speed }).result, 'lies');
    const { toTarget, toPin } = round.stance();
    assert.equal(toTarget, toPin, `${speed}`);
  }
});

void test('only a strong drive carries the bay to the green', () => {
  const over = (speed: number) => {
    const round = start(horseshoeBay, breeze);
    const { result } = round.play({ ...full, speed }),
      [x, , z] = round.stance().at;
    return result === 'lies' ? surfaceAt(horseshoeBay.venue, x, z).name : result;
  };
  assert.equal(over(700), 'water');
  assert.notEqual(over(750), 'Green');
  for (const speed of [800, 830]) assert.equal(over(speed), 'Green', `${speed}`);
});

void test('a drive past the bend leaves only the pin to aim for', () => {
  for (const aim of [-6, -3, 0, 3, 6]) {
    const round = start(horseshoeBay);
    round.turn(1);
    assert.equal(round.play({ ...full, speed: 856, aim }).result, 'lies');
    assert.equal(round.stance().toTarget, round.stance().toPin, `aim ${aim}`);
  }
});

void test('a penalty leaves a dry ball in bounds, no nearer the hole than it was lost', () => {
  const seen = new Set<string>();
  for (const hole of holes) {
    const { venue, pin, hazard, bounds, name } = hole;
    for (const speed of [450, 700])
      for (let turn = -70; turn <= 70; turn += 20) {
        const round = start(hole),
          { at, toPin } = round.stance();
        round.aim({ turn });
        const { shot, result } = round.play({ ...full, speed });
        const past = bounds(shot.path.at(-3)!, shot.path.at(-1)!) > radius;
        assert.equal(result === 'out', past, `${name}, ${speed} at ${turn}: ${result}`);
        if (past && shot.wet) seen.add('wet and out');
        if (result === 'lies' || result === 'holed') continue;
        const now = round.stance(),
          [x, , z] = now.at,
          where = `${name}, ${speed} at ${turn}: ${result}, ${x}, ${z}`;
        assert.equal(round.strokes(), 2, where);
        if (now.at === at) {
          seen.add(`${result} again`);
          continue;
        }
        seen.add(`${result} drop`);
        assert.notEqual(result, 'out', where);
        assert.ok(venue.height(x, z) > (venue.waterline?.(x, z) ?? -Infinity), where);
        assert.ok(venue.surfaces(x, z)[3] > 0 && (hazard?.(x, z) ?? 1) > 0, where);
        assert.ok(now.toPin < toPin, where);
        // Every drop is on the edge the ball crossed or straight back from it.
        let closest = Infinity;
        for (let i = 0; i < shot.path.length; i += 3)
          closest = Math.min(closest, Math.hypot(shot.path[i] - pin[0], shot.path[i + 2] - pin[1]));
        assert.ok(now.toPin >= closest, where);
      }
  }
  for (const each of ['water drop', 'hazard drop', 'out again', 'wet and out'])
    assert.ok(seen.has(each), each);
});

void test('a ball lost in water with a drop zone is played from there, or again if hit from nearer', () => {
  for (const hole of holes) {
    const { drop, venue, pin, name } = hole;
    if (!drop) continue;
    const [x, z] = drop.at;
    assert.equal(surfaceAt(venue, x, z).name, 'Fairway', name);
    // Hit at the pin from just outside the zone, from it, then from just inside it.
    for (const share of [1.05, 1, 0.95]) {
      const from = [pin[0] + share * (x - pin[0]), pin[1] + share * (z - pin[1])] as const,
        round = start({ ...hole, tee: [...from], routes: undefined });
      const lost = [450, 500, 550, 600, 650, 700].some((speed) => {
        round.restart();
        const { shot, result } = round.play({ ...full, speed, backswing: 240 }),
          [endX, , endZ] = shot.path.subarray(-3);
        return result === 'water' && drop.water(endX, endZ) < 0;
      });
      assert.ok(lost, `${name}: no ball was lost`);
      const { at } = round.stance(),
        to = share > 1 ? [x, z] : from;
      assert.ok(Math.hypot(at[0] - to[0], at[2] - to[1]) < 1e-9, `${name}, from ${share}`);
    }
  }
});

void test('every hole starts aimed straight at the pin', () => {
  for (const hole of holes) {
    const { heading, at } = start(hole).stance();
    const straight = Math.atan2(hole.pin[0] - at[0], at[2] - hole.pin[1]);
    assert.ok(Math.abs(heading - straight) < 1e-9, hole.name);
  }
});

void test('trees stand in the rough', () => {
  for (const { name, venue } of holes)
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

void test('every tee, green and stop on the way is dry and in bounds', () => {
  for (const { name, venue, tee, pin, routes } of holes)
    for (const [x, z] of [tee, pin, ...(routes ?? []).flatMap(({ via }) => via)]) {
      assert.ok(venue.surfaces(x, z)[3] > 0, `${name}: ${x}, ${z}`);
      assert.ok(venue.height(x, z) > (venue.waterline?.(x, z) ?? -Infinity), `${name}: ${x}, ${z}`);
    }
});

void test('landmarks have room outside play or over open water', () => {
  for (const { name, venue, landmark } of holes) {
    if (!landmark) continue;
    const {
      at: [x, z],
      kind,
    } = landmark;
    if (kind === 'sailboat') {
      assert.ok(venue.height(x, z) < venue.water!.level - 2, name);
    } else {
      assert.ok(venue.surfaces(x, z)[3] < -6, name);
      assert.ok(
        venue.trees.every((tree) => Math.hypot(x - tree.x, z - tree.z) > tree.radius + 5),
        name,
      );
    }
  }
});
