import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Habit } from '../graphics/trees';
import { driver, fly, launch, radius, step, type Ground } from './golfFlight.ts';
import { golfRound, usual, sizeFor } from './golfRound.ts';
import { treeContact } from './golfTrees.ts';
import gate from './holes/timberGate.ts';

const flat: Ground = { height: () => 0, surfaces: () => [-9, 9, 9, 9] };
const field = (habit: Habit): Ground => ({ ...flat, trees: [{ x: 0, z: 0, radius: 3, habit }] });
const fast = { speed: 70, loft: 0.01, spin: 0, tilt: 0 };

void test('both giants stop a direct drive, with a clear lane between', () => {
  const {
    venue,
    tee: [x, z],
  } = gate;
  const from = [x, venue.height(x, z) + 0.04 + radius, z] as const;
  const drive = launch({ backswing: 240, speed: 700, aim: 0, curve: 0 }, driver);
  const giants = venue.trees.filter((tree) => tree.height !== undefined);
  assert.equal(giants.length, 2);
  for (const tree of giants) {
    const heading = Math.atan2(tree.x - x, z - tree.z);
    const shot = fly(venue, from, drive, heading);
    assert.ok(shot.struckTree && shot.struckTree < shot.landed);
    const along = (i: number) =>
      (shot.path[i] - x) * Math.sin(heading) - (shot.path[i + 2] - z) * Math.cos(heading);
    const contact = 3 * Math.ceil(shot.struckTree / step);
    assert.ok(along(contact) > along(shot.path.length - 3) + 3);
    assert.deepEqual(fly(venue, from, drive, heading), shot);
  }
  const [tx, tz] = gate.routes![0].via[0],
    heading = Math.atan2(tx - x, z - tz);
  const open = { ...venue, trees: [] };
  assert.deepEqual(fly(venue, from, drive, heading), fly(open, from, drive, heading));
  // A few degrees either side of the route should catch the overhanging
  // boughs, well before the shot reaches either trunk.
  for (const degrees of [-4, 3]) {
    const line = heading + (degrees * Math.PI) / 180;
    const clipped = fly(venue, from, drive, line);
    const clear = fly(open, from, drive, line);
    const carry = (shot: typeof clipped) => {
      const i = 3 * Math.round(shot.landed / step);
      return Math.hypot(shot.path[i] - x, shot.path[i + 2] - z);
    };
    assert.ok(carry(clipped) < carry(clear) - 5);
  }
});

void test('the usual crosswind takes a straight drive into the right pine, with room to aim left', () => {
  const {
    venue,
    tee: [x, z],
    pin,
    routes,
  } = gate;
  const tee = [x, venue.height(x, z) + 0.04 + radius, z] as const;
  const wind = () => [3.2, -1.85] as const;
  const swing = { backswing: 240, speed: 700, aim: 0, curve: 0 };
  const round = golfRound(venue, tee, pin, routes, wind);
  round.turn(1);
  const { shot } = round.play(swing);
  assert.ok(shot.struckTree && shot.struckTree < shot.landed);
  const aimed = golfRound(venue, tee, pin, routes, wind);
  aimed.turn(1);
  aimed.aim({ turn: -3 });
  const clear = golfRound({ ...venue, trees: [] }, tee, pin, routes, wind);
  clear.turn(1);
  clear.aim({ turn: -3 });
  assert.deepEqual(aimed.play(swing).shot, clear.play(swing).shot);
});

void test('a drive sweeps through the entire step, with less speed lost on a graze', () => {
  const pine = field('pine');
  // Both ends of this step are clear of the narrow trunk.
  const cross = treeContact(pine.trees!, flat.height, radius)(0, 1, 0.28, 0, 0, -0.56);
  assert.ok(cross && cross.at > 0 && cross.at < 1 && !cross.branch);
  const direct = fly(pine, [0, 1, 5], fast),
    graze = fly(pine, [0.1, 1, 5], fast);
  assert.ok(direct.path.at(-1)! > 5);
  assert.ok(graze.struckTree && graze.path.at(-3)! > 5 && graze.path.at(-1)! < 0);
  const clear = [0.5, 1, 5] as const;
  assert.deepEqual(fly(pine, clear, fast), fly(flat, clear, fast));
});

void test('a ball rolling into a trunk rebounds and settles on the near side', () => {
  for (const habit of ['round', 'pine', 'palm'] as const) {
    const shot = fly(field(habit), [0, radius, 3], { ...fast, loft: 0, speed: 4 });
    assert.ok(shot.struckTree && shot.stopped < 3, habit);
    let closest = Infinity;
    for (let i = 2; i < shot.path.length; i += 3) closest = Math.min(closest, shot.path[i]);
    assert.ok(closest > 0 && shot.path.at(-1)! > closest, habit);
  }
});

void test('wood deflects, leaves slow the ball gradually, and a shot above stays clear', () => {
  const oak = field('round');
  const sweep = treeContact(oak.trees!, flat.height, radius);
  let branch = false;
  for (let z = 6; z > -6; z -= 0.25) {
    const hit = sweep(1.5, 4, z, 0, 0, -0.25);
    if (hit && hit.at < 1) {
      branch = hit.branch;
      break;
    }
  }
  assert.ok(branch);
  const middle = fly(oak, [1.5, 7, 5], fast),
    edge = fly(oak, [5, 7, 5], fast);
  assert.equal(middle.struckTree, undefined);
  assert.equal(edge.struckTree, undefined);
  assert.ok(
    middle.path.at(-1)! > edge.path.at(-1)! &&
      edge.path.at(-1)! > fly(flat, [5, 7, 5], fast).path.at(-1)!,
  );
  assert.deepEqual(fly(oak, [0, 12, 5], fast), fly(flat, [0, 12, 5], fast));
});

void test('a slow shot drops through the branches instead of hanging in midair', () => {
  const shot = fly(field('round'), [-0.1, 6, 5], { ...fast, speed: 10 });
  assert.ok(shot.struckTree && shot.stopped < 10);
  assert.ok(Math.abs(shot.path.at(-2)! - radius) < 0.00001);
});

void test('a trunk can hold a ball on a slope too steep for grass alone', () => {
  const bank = { ...field('pine'), height: (_x: number, z: number) => 0.18 * z };
  const shot = fly(bank, [0, bank.height(0, 3) + radius, 3], { ...fast, loft: 0, speed: 2 });
  assert.ok(shot.struckTree && shot.stopped < 3);
  assert.ok(shot.path.at(-1)! > 0 && shot.path.at(-1)! < 0.5);
});

void test('tree bases follow the ground even when reusing the same planting', () => {
  const pine = field('pine');
  for (const y of [0, 20]) {
    const shot = fly({ ...pine, height: () => y }, [0, y + 1, 5], fast);
    assert.ok(shot.struckTree);
  }
});

void test('the aim marker accounts for a tree in the way', () => {
  const ground: Ground = {
    ...flat,
    trees: [{ x: 0, z: -30, radius: 4, habit: 'pine', height: 40 }],
  };
  const round = golfRound(ground, [0, radius + 0.04, 0], [0, -240]);
  const { target, club, meant } = round.stance();
  const { shot } = round.play({ ...usual(sizeFor(meant, club, 1)), aim: 0, curve: 0 });
  assert.ok(shot.struckTree && target[1] > -30);
  assert.deepEqual(target, [shot.path.at(-3), shot.path.at(-1)]);
});
