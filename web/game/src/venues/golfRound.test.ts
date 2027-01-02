import assert from 'node:assert/strict';
import { test } from 'node:test';
import { about, distance, scoreName, slopeName, toPar } from 'shared/golf/words';
import { clubs, driver, putter, radius, type Ground } from './golfFlight.ts';
import { golfRound } from './golfRound.ts';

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
  for (const distance of [55, 75, 90, 105, 120, 135, 147, 163, 178, 192, 211, 232]) {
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

void test('the driver is only for the tee', () => {
  const round = from(-1, 400);
  assert.equal(round.stance().club, driver);
  round.play(full);
  const { bag, club, clubIndex, toPin } = round.stance();
  assert.ok(toPin > 160, `${toPin} m left`);
  assert.ok(!bag.includes(driver) && club !== driver);
  assert.equal(bag[clubIndex], club);
  round.aim({ club: 0 });
  assert.equal(round.stance().club.name, '3 wood');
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

void test('a ball out of bounds costs a stroke and is played again', () => {
  const round = from(3, 130),
    before = round.stance();
  // A slice far enough to the right to finish in the trees.
  const { result } = round.play({ ...full, curve: 30 });
  assert.equal(result, 'out');
  assert.equal(round.strokes(), 2);
  assert.deepEqual(round.stance(), before);
});

void test('a ball is out once all of it is past the edge, and not before', () => {
  const stop = from(3, 130).play(full).shot.path.at(-3)!;
  for (const [past, result] of [
    [0.5, 'out'],
    [radius / 2, 'lies'],
    [-0.5, 'lies'],
  ] as const) {
    const round = golfRound(
      ground(),
      [3, radius, 130],
      hole,
      undefined,
      undefined,
      undefined,
      (x) => x - stop + past,
    );
    assert.equal(round.play(full).result, result, `${past} m past`);
  }
});

void test('water and hazards past the edge are out of bounds, and give no drop', () => {
  const land = ground(),
    wet = { ...land, waterline: (_: number, z: number) => (z < 110 ? 1 : -1) },
    canyon = (_: number, z: number) => z - 110;
  for (const [place, hazard] of [
    [wet, undefined],
    [land, canyon],
  ] as const)
    for (const [edge, result] of [
      [115, 'out'],
      [-500, hazard ? 'hazard' : 'water'],
    ] as const) {
      const round = golfRound(
        place,
        [-1, radius, 130],
        hole,
        undefined,
        undefined,
        hazard,
        (_, z) => edge - z,
      );
      const before = round.stance();
      assert.equal(round.play({ ...full, backswing: 60 }).result, result);
      assert.equal(round.strokes(), 2);
      if (result === 'out') assert.deepEqual(round.stance(), before);
    }
});

void test('a putt well read drops at the pace asked for, and ends the hole', () => {
  for (const [land, tilted] of [
    [ground(), false],
    [ground((x) => 0.03 * x), true],
    [ground((_, z) => 0.02 * z), true],
  ] as const)
    for (const [x, z] of [
      [-2, 1],
      [4, 5],
      [-1, -8],
    ]) {
      const round = from(x, z, land);
      // Turn half a degree at a time, as the phone does.
      const holed = [];
      for (let turn = -30; turn <= 30; turn += 0.5) {
        round.aim({ turn });
        const { full: speed } = round.stance();
        if (round.play({ ...full, speed }).result === 'holed') {
          holed.push(turn);
          assert.ok(round.progress().holed);
          assert.equal(round.strokes(), 1);
        }
        round.restart();
        assert.ok(!round.progress().holed && round.strokes() === 0);
      }
      assert.ok(holed.length, `from ${x}, ${z}`);
      if (!tilted) assert.ok(holed.includes(0));
    }
});

void test('the shortest putt asks for a stroke that counts, and drops', () => {
  for (const metres of [0.1, 0.2, 0.3]) {
    const round = from(-0.01, metres),
      { club, full: speed } = round.stance();
    assert.equal(club, putter);
    assert.ok(speed >= 30, `${metres} m: ${speed}`);
    assert.equal(round.play({ ...full, speed }).result, 'holed', `${metres} m`);
  }
});

void test('a putt aimed at the hole misses across a slope', () => {
  const round = from(
    0,
    6,
    ground((x) => 0.03 * x),
  );
  const { shot, result } = round.play({ ...full, speed: round.stance().full });
  assert.equal(result, 'lies');
  assert.ok(shot.path.at(-3)! < -0.3, 'it falls down the slope');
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

void test('distances read in yards, and putts in feet and inches', () => {
  assert.deepEqual(
    [distance(137.16), about(137.16), about(9.144)],
    ['150 yd', '~150 yd', '~10 yd'],
  );
  assert.deepEqual(
    [3.048, 0.3048, 0.1524].map((metres) => distance(metres, true)),
    ['10 ft', '1 ft', '6 in'],
  );
});

void test('a slope is given with its size and the way the ball will go', () => {
  assert.equal(slopeName({ climb: 0.18, side: 0.041 }, 6), 'Uphill 3% · slopes left 4%');
  assert.equal(slopeName({ climb: 0, side: -0.06 }, 6), 'Slopes right 6%');
  assert.equal(slopeName({ climb: -0.02, side: 0.004 }, 6), 'Flat');
});

void test('scores have their names', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 8].map((strokes) => scoreName(strokes, 3)),
    ['Hole in one!', 'Birdie!', 'Par!', 'Bogey', 'Double bogey', '5 over par'],
  );
  assert.deepEqual(
    [1, 3, 4, 8].map((strokes) => toPar(strokes, 3)),
    ['−2', 'Even', '+1', '+5'],
  );
});

// A pond 2 m deep wherever this is true.
const pond = (wet: (x: number, z: number) => boolean): Ground => ({
  ...ground((x, z) => (wet(x, z) ? -2 : 0)),
  waterline: () => -0.5,
});

void test('a ball in water is dropped where it went in, for a stroke', () => {
  const round = from(
    -1,
    130,
    pond((_, z) => z > 40 && z < 110),
  );
  round.aim({ turn: 2 });
  const { shot, result } = round.play({ ...full, backswing: 60 });
  assert.ok(shot.wet);
  assert.equal(result, 'water');
  assert.equal(round.strokes(), 2);
  const { at, teed, turn, club, toPin } = round.stance();
  assert.ok(at[2] >= 110 && at[2] < 110 + 2.8, `dropped at ${at.join()}`);
  assert.ok(toPin >= 110 && !teed && turn === 0 && club !== driver);
  assert.equal(at[1], radius);
  assert.equal(round.play(full).result, 'lies');
  assert.equal(round.strokes(), 3);
});

void test('with only water behind it, a ball is dropped back across the water', () => {
  // It carries an island green that comes to a point at the back, which leaves no room for a
  // drop behind where it crossed.
  const island = (x: number, z: number) => z < 12 && Math.abs(x) < 0.5 * (z + 12);
  const round = from(
    -1,
    130,
    pond((x, z) => !island(x, z) && z < 100),
  );
  const { shot, result } = round.play({ ...full, speed: 856 });
  assert.equal(result, 'water');
  const { path } = shot;
  let i = path.length - 3;
  while (!island(path[i], path[i + 2]) && i > 0) i -= 3;
  assert.ok(i > 0 && path[i + 2] < 0, 'over the island first');
  // In line with the hole and the point it crossed, that is further into the water.
  assert.ok(round.stance().at[2] >= 100, `${round.stance().at.join()}`);
});

void test('a ball is played again if a drop would be no nearer the hole', () => {
  const round = from(
      -1,
      130,
      pond((_, z) => z > 131),
    ),
    before = round.stance();
  round.aim({ turn: 180 });
  assert.equal(round.play(full).result, 'water');
  round.aim({ turn: 0 });
  assert.equal(round.strokes(), 2);
  assert.deepEqual(round.stance().at, before.at);
  assert.ok(round.stance().teed);
});

void test('a ball in a hazard is dropped at its edge', () => {
  // Left out of the open ground too, as real venues give it.
  const canyon = (_: number, z: number) => Math.abs(z - 75) - 35,
    land = ground();
  const round = golfRound(
    {
      ...land,
      surfaces(x, z) {
        const [mown, putting, sand, open] = land.surfaces(x, z);
        return [mown, putting, sand, Math.min(open, canyon(x, z))];
      },
    },
    [-1, radius, 130],
    hole,
    undefined,
    undefined,
    canyon,
    (x) => x - 4,
  );
  assert.equal(round.play({ ...full, backswing: 60 }).result, 'hazard');
  assert.equal(round.strokes(), 2);
  const [, , z] = round.stance().at;
  assert.ok(z > 110 && z < 112.8, `${z}`);
});

void test('a hole starts aimed at the pin, and a route is followed once chosen', () => {
  const land = ground(),
    corner = [-100, 0] as const;
  const round = golfRound(land, [-100, radius, 130], hole, [{ name: 'Around', via: [corner] }]);
  const direct = round.stance();
  assert.ok(Math.abs(direct.heading - Math.atan2(100, 130)) < 0.01);
  assert.equal(direct.toTarget, direct.toPin);
  round.turn(1);
  assert.ok(Math.abs(round.stance().heading) < 0.01);
  assert.equal(round.stance().route, 'Around');
  assert.ok(Math.abs(round.stance().toTarget - 130) < 0.1);
  round.turn(1);
  assert.ok(round.stance().heading > 0.5);
  assert.equal(round.stance().toTarget, round.stance().toPin);
  round.turn(1);
  round.restart();
  assert.equal(round.stance().heading, direct.heading, 'starting over aims at the pin again');
  round.turn(1);
  // Near the corner only the pin is left to aim for.
  round.play(full);
  assert.equal(round.stance().toTarget, round.stance().toPin);
  assert.equal(round.stance().route, undefined);
});

void test('a short shot is meant for the pin, and a long one for as far as the club goes', () => {
  const distant = from(-1, 300);
  distant.aim({ club: 5 });
  assert.equal(distant.stance().meant, distant.stance().full);
  // With the pin out of reach, no swing is too fast.
  assert.equal(distant.practice({ ...full, speed: 850 }).expected, 850);
  const { distances, meant, full: far, club, clubIndex } = from(-1, 40).stance();
  assert.equal(club, clubs[clubIndex]);
  assert.ok(Math.abs(meant - 40) < 0.5, `${meant}`);
  assert.equal(far, distances[3]);
  for (let i = 1; i < 4; i++) assert.ok(distances[i] > distances[i - 1] * 1.15);
});

void test('the player can choose the club and direction', () => {
  const round = from(-1, 140),
    { heading } = round.stance();
  round.aim({ club: 3 });
  round.aim({ goal: round.stance().distances[1] });
  round.aim({ turn: 90 });
  const { club, clubIndex, turn, distances, meant, target, ...stance } = round.stance();
  assert.equal(club, clubs[3]);
  assert.deepEqual([clubIndex, turn], [3, 90]);
  assert.ok(Math.abs(meant - distances[1]) < 1e-9);
  assert.ok(Math.abs(stance.heading - heading - Math.PI / 2) < 1e-9);
  // This way is all rough, which stops the ball a little sooner.
  assert.ok(Math.abs(target[0] - meant + 1) < 5 && Math.abs(target[1] - 140) < 1, target.join());
  const { shot } = round.play({ ...full, backswing: 120, speed: 700 * 0.5 ** 0.45 });
  assert.ok(Math.hypot(shot.path.at(-3)! - target[0], shot.path.at(-1)! - target[1]) < 0.5);
});

void test('a place on the map picks the direction, club and distance', () => {
  const round = from(-1, 140);
  const picked = (x: number, z: number) => {
    round.aim({ to: [x, z] });
    const { clubIndex, turn } = round.stance();
    return [clubIndex, turn];
  };
  const at = (name: string) => clubs.findIndex((club) => club.name === name);
  round.aim({ club: at('9 iron') });
  const { distances } = round.stance();
  assert.equal(picked(-1, 140 - distances[3] + 3)[0], at('9 iron'), 'keeps the club');
  assert.deepEqual(picked(-1, 140 - 148)[0], at('7 iron'), 'a longer club');
  assert.deepEqual(picked(-1, 140 - 63)[0], at('Lob wedge'), 'a shorter one');
  assert.ok(Math.abs(picked(99, 140)[1] - 90) < 1);
  // Another club is played for the same place.
  round.aim({ to: [-1, 80] });
  round.aim({ club: at('5 iron') });
  assert.ok(Math.abs(round.stance().meant - 60) < 1e-9);
  assert.equal(round.stance().toTarget, 60);
  const before = round.stance();
  round.aim({ to: [NaN, 0] });
  assert.deepEqual(round.stance(), before);
});

void test('turns wrap, and nonsense is ignored', () => {
  const round = from(-1, 140);
  const turned = (turn: number) => {
    round.aim({ turn });
    return round.stance().turn;
  };
  assert.deepEqual([190, -190, 730, 180, -180].map(turned), [-170, 170, 10, 180, -180]);
  round.aim({ club: 2, goal: 100, turn: 5 });
  const before = round.stance();
  for (const club of [NaN, -1, 1.5, clubs.length, '1']) round.aim({ club: club as number });
  for (const goal of [NaN, -5, 0, '1', null]) round.aim({ goal: goal as number });
  for (const turn of [NaN, Infinity, '9', null]) round.aim({ turn: turn as number });
  assert.deepEqual(round.stance(), before);
});

void test('choices last until the ball lies somewhere else', () => {
  const round = from(3, 130);
  const { clubIndex } = round.stance();
  round.aim({ club: 1, goal: 100, turn: 4 });
  const chosen = round.stance();
  assert.equal(round.play({ ...full, curve: 30 }).result, 'out');
  assert.deepEqual(round.stance(), chosen, 'kept after a ball out of bounds');
  round.restart();
  assert.equal(round.stance().turn, 0);
  assert.equal(round.stance().clubIndex, clubIndex);
  round.aim({ turn: -10 });
  assert.equal(round.play(full).result, 'lies');
  assert.equal(round.stance().turn, 0);
});

void test('a putt is aimed at the hole until the player turns', () => {
  const round = from(
      0,
      6,
      ground((x, z) => 0.03 * x - 0.02 * z),
    ),
    read = round.stance();
  round.aim({ club: 2, goal: 3 });
  assert.deepEqual(round.stance(), read, 'club and distance do nothing');
  assert.equal(read.clubIndex, -1);
  assert.deepEqual(read.distances, []);
  assert.ok(Math.abs(read.heading) < 1e-9);
  assert.ok(Math.abs(read.meant - 6) < 1e-6);
  assert.ok(Math.hypot(...read.target) < 1e-6);
  assert.ok(Math.abs(read.slope!.climb - 0.12) < 1e-6 && Math.abs(read.slope!.side - 0.03) < 1e-6);

  round.aim({ turn: 10 });
  const turned = round.stance();
  assert.ok(Math.abs(turned.heading - Math.PI / 18) < 1e-9);
  assert.equal(turned.full, read.full, 'the pace stays');
  assert.ok(Math.abs(Math.hypot(turned.target[0], turned.target[1] - 6) - 6) < 1e-6);
});

void test('a slope is measured across the way to the hole', () => {
  // From the left of the hole, the right of the putt is toward +z.
  const { slope } = from(
    -6,
    0,
    ground((x, z) => 0.01 * x + 0.03 * z),
  ).stance();
  assert.ok(Math.abs(slope!.climb - 0.06) < 1e-6 && Math.abs(slope!.side - 0.03) < 1e-6);
});

void test('practice measures a swing and leaves the ball', () => {
  const round = from(
    6,
    100,
    ground((_, z) => 0.05 * z),
  );
  round.aim({ goal: round.stance().distances[1], turn: 30 });
  const before = round.stance();
  const usual = round.practice({ backswing: 120, speed: 512, aim: 9, curve: 20 });
  assert.ok(Math.abs(usual.expected / 512 - 1) < 0.02, 'the right speed for this distance');
  assert.ok(round.practice(full).expected < 400, 'a full swing is far too fast for it');
  assert.equal(usual.meant, before.meant);
  assert.ok(Math.abs(usual.distance - before.meant) < 0.5, 'whatever the aim, curve or slope');
  assert.ok(round.practice({ ...full, backswing: 50 }).distance < before.distances[3]);
  assert.equal(round.stance(), before);
  assert.equal(round.strokes(), 0);
});

void test('a practice putt allows for the slope, like a real one', () => {
  for (const climb of [0, -0.02, 0.02]) {
    const round = from(
        0,
        6,
        ground((_, z) => climb * z),
      ),
      { full: speed } = round.stance();
    const good = round.practice({ ...full, speed });
    assert.equal(good.expected, speed);
    assert.ok(
      Math.abs(good.distance - good.meant) < 1e-9,
      'the right pace goes the right distance',
    );
    const { distance } = round.practice({ ...full, speed: 0.8 * speed }),
      [x, , z] = round.play({ ...full, speed: 0.8 * speed }).shot.path.subarray(-3);
    assert.ok(Math.abs(distance - Math.hypot(x, z - 6)) < 0.4, `${distance} on ${climb}`);
  }
});

void test('the last shot can be taken back once', () => {
  const round = from(-1, 140);
  assert.ok(!round.undo(), 'nothing to take back');
  round.aim({ club: 2, turn: 5 });
  const before = round.stance();
  round.play(full);
  round.aim({ turn: 50 });
  assert.ok(round.undo());
  assert.deepEqual(round.stance(), before);
  assert.equal(round.strokes(), 0);
  assert.ok(!round.undo());

  const putt = from(-1, 2);
  putt.play({ ...full, speed: putt.stance().full });
  assert.ok(putt.progress().holed && putt.undo() && !putt.progress().holed);

  const lost = from(3, 130);
  lost.play({ ...full, curve: 30 });
  assert.ok(lost.undo());
  assert.equal(lost.strokes(), 0);
  lost.play(full);
  lost.restart();
  assert.ok(!lost.undo(), 'not past a restart');
});

void test('wind is read once for each shot and never for a putt', () => {
  let asked = 0;
  const wind = () => {
    asked++;
    return [5, 0] as const;
  };
  const windy = (x: number, z: number) =>
    golfRound(ground(), [x, radius, z], hole, undefined, wind);
  const round = windy(-20, 140),
    { distances } = round.stance();
  assert.deepEqual(distances, from(-20, 140).stance().distances);
  assert.equal(round.practice(full).distance, distances[3]);
  assert.equal(asked, 0);
  const x = round.play(full).shot.path.at(-3)!;
  assert.ok(x > from(-20, 140).play(full).shot.path.at(-3)! + 8);
  assert.equal(asked, 1);
  const putt = windy(-1, 5);
  assert.equal(putt.play({ ...full, speed: putt.stance().full }).result, 'holed');
  assert.equal(asked, 1);
});

void test('another round can carry on from where one got to', () => {
  const tee = [0, radius, 200] as const,
    round = golfRound(ground(), tee, hole);
  round.play({ ...full, backswing: 130, speed: 530 });
  const { at, lie } = round.stance(),
    again = golfRound(
      ground(),
      tee,
      hole,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      round.progress(),
    );
  assert.equal(again.strokes(), 1);
  assert.deepEqual(again.stance().at, at);
  assert.equal(again.stance().lie, lie);
  // Saved as text, the tee is still the tee, where the driver can be used.
  const saved = JSON.parse(JSON.stringify({ strokes: 2, holed: false, ball: tee })) as never;
  assert.ok(
    golfRound(ground(), tee, hole, [], undefined, undefined, undefined, saved).stance().teed,
  );
});
