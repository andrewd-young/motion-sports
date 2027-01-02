import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import {
  ballAt,
  clubs,
  fly,
  green,
  launch,
  putter,
  puttTurn,
  radius,
  step,
  type Ground,
  type Shot,
} from './golfFlight.ts';

// Level ground of a single surface, in the order golfHole gives them.
type Kind = 'fairway' | 'green' | 'sand' | 'rough';
const field = (kind: Kind, height: Ground['height'] = () => 0): Ground => ({
  height,
  surfaces: () => [
    kind === 'fairway' ? -9 : 9,
    kind === 'green' ? -9 : 9,
    kind === 'sand' ? -9 : 9,
    9,
  ],
});
const iron = clubs.find(({ name }) => name === '7 iron')!;
// Short strokes with the putter, and the rest with a 7 iron.
const strike = (backswing: number, speed: number, curve = 0) =>
  launch({ backswing, speed, aim: 0, curve }, backswing < 100 ? putter : iron);
const hit = (backswing: number, speed: number, curve = 0, ground = field('fairway')) =>
  fly(ground, [0, ground.height(0, 0) + radius, 0], strike(backswing, speed, curve));
const rest = (shot: Shot) => ballAt(shot, Infinity, new Vector3());
const landing = (shot: Shot) => ballAt(shot, shot.landed, new Vector3());

void test('a full swing carries to the green and a half swing falls short', () => {
  for (const [backswing, speed] of [
    [207, 587],
    [240, 700],
    [282, 829],
  ]) {
    const carry = -landing(hit(backswing, speed)).z;
    assert.ok(carry > 115 && carry < 165, `full carry ${carry}`);
  }
  for (const [backswing, speed] of [
    [111, 438],
    [152, 629],
  ]) {
    const carry = -landing(hit(backswing, speed)).z;
    assert.ok(carry > 30 && carry < 115, `half carry ${carry}`);
  }
});

void test('longer clubs go further and lower', () => {
  const swing = (club: (typeof clubs)[number]) => {
    const { path } = fly(
      field('fairway'),
      [0, radius, 0],
      launch({ backswing: 240, speed: 700, aim: 0, curve: 0 }, club),
    );
    return -path.at(-1)!;
  };
  const far = clubs.map(swing);
  for (let i = 1; i < far.length; i++) {
    const gap = far[i - 1] - far[i];
    assert.ok(gap > 12 && gap < 23, `${clubs[i].name} goes ${gap} m less`);
    assert.ok(clubs[i].loft >= clubs[i - 1].loft);
  }
  assert.ok(Math.abs(far[0] - 232) < 3, `the driver goes ${far[0]} m`);
});

void test('an iron flies like one on a launch monitor', () => {
  // Trackman's average tour 8 iron: 146 m carry, 28 m high, landing at 50°.
  const shot = fly(field('fairway'), [0, radius, 0], {
    speed: 51.4,
    loft: (18.1 * Math.PI) / 180,
    spin: (7998 * Math.PI) / 30,
    tilt: 0,
  });
  const down = landing(shot),
    // The ball is set level with the ground as it lands, so measure just before.
    before = ballAt(shot, shot.landed - 0.04, new Vector3()),
    after = ballAt(shot, shot.landed - 0.02, new Vector3());
  let peak = 0;
  let peakAt = 0;
  for (let i = 1; i < shot.path.length; i += 3)
    if (shot.path[i] > peak) {
      peak = shot.path[i];
      peakAt = shot.path[i + 1] / down.z;
    }
  // A parabola peaks halfway. Drag and spin push that later and steepen the drop.
  assert.ok(peakAt > 0.62 && peakAt < 0.72, `peaks ${peakAt} of the way`);
  assert.ok(Math.abs(-down.z - 146) < 5, `carry ${-down.z}`);
  assert.ok(Math.abs(peak - 28) < 3, `peak ${peak}`);
  const steep = Math.atan2(before.y - after.y, before.z - after.z) * (180 / Math.PI);
  assert.ok(Math.abs(steep - 50) < 3, `landing angle ${steep}`);
});

void test('small slow strokes roll like putts', () => {
  let last = 0;
  for (const [backswing, speed] of [
    [8, 35],
    [15, 60],
    [36, 150],
  ]) {
    const shot = hit(backswing, speed, 0, field('green'));
    for (let i = 1; i < shot.path.length; i += 3)
      assert.ok(Math.abs(shot.path[i] - radius) < 0.001, 'stays on the ground');
    const distance = -rest(shot).z;
    assert.ok(distance > last + 1 && distance < 35, `rolled ${distance}`);
    last = distance;
  }
});

void test('a putt off the peg rolls as far as one from the ground', () => {
  const off = strike(60, 250);
  const peg = rest(fly(field('fairway'), [0, 0.04 + radius, 0], off));
  assert.ok(peg.distanceTo(rest(hit(60, 250))) < 1e-6);
});

void test('a slice bends right and a hook bends left', () => {
  const straight = rest(hit(240, 700)),
    slice = landing(hit(240, 700, 30)),
    hook = landing(hit(240, 700, -30)),
    slight = landing(hit(240, 700, 10));
  assert.equal(Math.abs(straight.x), 0);
  assert.ok(slice.x > 10 && slice.x < 30, `slice ${slice.x}`);
  assert.ok(Math.abs(slice.x + hook.x) < 0.001, 'mirrored');
  assert.ok(slight.x > 2 && slight.x < slice.x / 2, `slight slice ${slight.x}`);
});

void test('the ball runs furthest on the green, then fairway, rough and sand', () => {
  for (const [backswing, speed] of [
    [240, 700],
    [36, 150],
  ]) {
    const runs = (['green', 'fairway', 'rough', 'sand'] as const).map((kind) => {
      const shot = hit(backswing, speed, 0, field(kind));
      return landing(shot).z - rest(shot).z;
    });
    for (let i = 1; i < runs.length; i++)
      assert.ok(runs[i] < runs[i - 1] * 0.8, `runs ${runs.join(', ')}`);
    assert.ok(runs[3] < 1.5, `sand ${runs[3]}`);
  }
});

void test('backspin checks an approach on the first bounce up to the grip limit', () => {
  // Start one step off the green so spin changes the bounce with almost no
  // time for aerodynamic lift or drag to change the incoming speed.
  const approach = (spin: number) =>
    fly(field('green'), [0, radius + 0.01, 0], {
      speed: 20,
      loft: -Math.atan2(16, 12),
      spin,
      tilt: 0,
    });
  const plain = approach(0),
    spun = approach(800),
    extra = approach(1200);
  const forward = (shot: Shot) =>
    (landing(shot).z - ballAt(shot, shot.landed + step, new Vector3()).z) / step;
  for (const shot of [plain, spun, extra]) {
    assert.equal(shot.landed, step);
    assert.ok(shot.impactSpeed && Math.abs(shot.impactSpeed - 16) < 0.1);
  }
  assert.ok(forward(spun) < forward(plain) - 2);
  assert.ok(Math.abs(forward(spun) - forward(extra)) < 0.05);
  assert.ok(rest(spun).z > rest(plain).z + 2);
});

void test('a full lob wedge runs less than a pitching wedge on the green', () => {
  const runs = (name: string) => {
    const club = clubs.find((c) => c.name === name)!;
    const ball = launch({ backswing: 240, speed: 700, aim: 0, curve: 0 }, club);
    const shot = fly(field('green'), [0, radius, 0], ball);
    return landing(shot).z - rest(shot).z;
  };
  const lob = runs('Lob wedge'),
    pitch = runs('Pitching wedge');
  assert.ok(lob > 0 && lob < pitch && pitch < 4, `lob ${lob} m, pitch ${pitch} m`);
  assert.equal(hit(60, 250).impactSpeed, undefined);
});

void test('slopes steer the ball', () => {
  const putt = (height: Ground['height']) => rest(hit(70, 300, 0, field('green', height)));
  const level = putt(() => 0),
    uphill = putt((_, z) => -0.03 * z),
    downhill = putt((_, z) => 0.03 * z),
    across = putt((x) => 0.03 * x);
  assert.ok(uphill.z > level.z + 1 && downhill.z < level.z - 1);
  assert.ok(across.x < -0.5, 'rolls down to the left');
  // Too steep to stop on, so it turns and rolls back past where it started.
  const shot = fly(
    field('green', (_, z) => Math.max(0, -0.3 * z)),
    [0, radius, 0],
    {
      speed: 3,
      loft: 0,
      spin: 0,
      tilt: 0,
    },
  );
  assert.ok(rest(shot).z > 0, `came back to ${rest(shot).z}`);
});

void test('a rolling ball drops off a ledge', () => {
  const ledge = field('green', (_, z) => (z > -2 ? 1 : 0));
  const shot = fly(ledge, [0, 1 + radius, 0], { speed: 4, loft: 0, spin: 0, tilt: 0 });
  const falling = ballAt(shot, 0.7, new Vector3());
  assert.ok(falling.y > 0.3 && falling.y < 1, `height ${falling.y}`);
  assert.ok(Math.abs(rest(shot).y - radius) < 0.001);
});

void test('every frame rate shows the same shot', () => {
  const play = (rate: number) => {
    const shot = hit(240, 700, 12),
      ball = new Vector3(),
      seen: Vector3[] = [];
    for (let frame = 0; frame / rate < shot.stopped + 1; frame++) {
      ballAt(shot, frame / rate, ball);
      if (frame % rate === 0) seen.push(ball.clone());
    }
    return [...seen, ball.clone()];
  };
  const slow = play(30);
  for (const rate of [60, 144, 240])
    play(rate).forEach((ball, second) => {
      assert.ok(ball.distanceTo(slow[second]) < 1e-5, `${rate} frames/s after ${second} s`);
    });
});

void test('a shot flies the same way whichever way it is aimed', () => {
  const off = strike(240, 700, 20);
  const ahead = rest(fly(field('fairway'), [0, radius, 0], off)),
    right = rest(fly(field('fairway'), [0, radius, 0], off, Math.PI / 2));
  assert.ok(Math.abs(right.x + ahead.z) < 0.01 && Math.abs(right.z - ahead.x) < 0.01);
});

void test('the hole takes a gentle putt and not a fast or wide one', () => {
  const roll = (speed: number, x = 0) =>
    fly(field('green'), [0, radius, 0], { speed, loft: 0, spin: 0, tilt: 0 }, 0, [x, -3]);
  const holed = roll(2);
  assert.ok(holed.holed);
  assert.ok(rest(holed).distanceTo(new Vector3(0, radius - 0.1, -3)) < 0.001, 'drops in');
  assert.ok(!roll(1.5).holed, 'short');
  assert.ok(!roll(4).holed, 'too fast');
  assert.ok(!roll(2, 0.07).holed, 'wide');
});

void test('a putt too fast to drop catches the lip', () => {
  const roll = (hole?: [number, number]) =>
    fly(field('green'), [0, radius, 0], { speed: 3, loft: 0, spin: 0, tilt: 0 }, 0, hole);
  const highest = ({ path }: Shot) => Math.max(...path.filter((_, i) => i % 3 === 1)) - radius;
  const missed = rest(roll()),
    centre = roll([0, -1]),
    edge = roll([-0.03, -1]);
  assert.ok(!centre.holed && !edge.holed);
  assert.ok(highest(centre) > 0.01, 'hops');
  assert.ok(-rest(centre).z < -missed.z / 2, 'loses most of its speed');
  assert.ok(rest(edge).x < -0.1, 'is knocked off line');
  assert.ok(rest(roll([0.07, -1])).distanceTo(missed) < 0.001, 'a wide one is untouched');
});

void test('the lip treats putts the same wherever a step falls', () => {
  for (const speed of [3, 4, 6])
    for (const aside of [0, 0.03, 0.045]) {
      const ends = [0, 0.2, 0.4, 0.6, 0.8].map((part) => {
        // Start part of a step further back, and that much faster.
        const back = part * speed * step,
          pace = Math.sqrt(speed * speed + 2 * green.drag * back);
        const from = [aside, radius, 1 + back] as const;
        return rest(
          fly(field('green'), from, { speed: pace, loft: 0, spin: 0, tilt: 0 }, 0, [0, 0]),
        );
      });
      const spread = Math.max(...ends.map((end) => end.distanceTo(ends[0])));
      assert.ok(spread < 0.3, `${speed} m/s, ${aside} m aside: ${spread} m apart`);
    }
});

void test('wind helps, holds back and drifts a ball in the air', () => {
  const blown = (x: number, z: number, off = strike(240, 700)) =>
    fly(field('fairway'), [0, radius, 0], off, 0, undefined, [x, z]);
  const calm = landing(hit(240, 700));
  assert.deepEqual(blown(0, 0).path, hit(240, 700).path, 'none changes nothing');
  // By rule of thumb each mile an hour ahead costs about 1% of the distance, and each
  // behind adds about half that.
  const breeze = 4.47;
  const share = (z: number) => landing(blown(0, z)).z / calm.z - 1;
  assert.ok(share(breeze) < -0.07 && share(breeze) > -0.13, `ahead ${share(breeze)}`);
  assert.ok(share(-breeze) > 0.03 && share(-breeze) < 0.08, `behind ${share(-breeze)}`);
  const right = landing(blown(breeze, 0)),
    left = landing(blown(-breeze, 0));
  assert.ok(right.x > 8 && right.x < 16, `drift ${right.x}`);
  assert.ok(Math.abs(right.x + left.x) < 0.001, 'mirrored');
  assert.ok(Math.abs(right.z - calm.z) < 1);
});

void test('wind leaves putts alone, even off a ledge', () => {
  const ledge = field('green', (_, z) => (z > -2 ? 1 : 0)),
    putt = { speed: 4, loft: 0, spin: 0, tilt: 0 };
  assert.deepEqual(
    fly(ledge, [0, 1 + radius, 0], putt, 0, undefined, [9, 9]),
    fly(ledge, [0, 1 + radius, 0], putt),
  );
});

void test('a slip in speed is forgiven alike with every club', () => {
  const gained = (backswing: number, speed: number) =>
    strike(backswing, 1.1 * speed).speed / strike(backswing, speed).speed;
  assert.ok(Math.abs(gained(60, 200) - gained(240, 700)) < 1e-9);
  assert.ok(gained(60, 200) < 1.1);
});

void test('putts to usual distances take strokes the size of real ones', () => {
  for (const metres of [3, 6, 12]) {
    const turn = puttTurn(Math.sqrt(2 * green.drag * metres)),
      // Recorded putts went back about this far for their speed.
      back = 0.24 * turn;
    assert.ok(back > 10 && back < 40, `${metres} m: ${back}`);
    const { z } = rest(hit(60, turn, 0, field('green')));
    assert.ok(Math.abs(-z - metres) < 0.1, `${z}`);
  }
});
