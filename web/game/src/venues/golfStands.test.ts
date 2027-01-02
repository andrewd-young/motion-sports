import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { crowd } from '../graphics/crowd.ts';
import { random } from '../graphics/random.ts';
import { fly, step, type Shot } from './golfFlight.ts';
import { dangers, room, seats, standing } from './golfStands.ts';
import { everyHole } from './holes/every.ts';

const holes = await everyHole(),
  watched = holes.filter(({ gallery }) => gallery);
const look = {
  shirts: [0],
  hats: [0],
  gears: [0],
  holding: { flag: 0, finger: 0, towel: 0 },
  seated: false,
  restless: false,
  shadows: false,
};

void test('people watch a few holes, and never the practice hole', () => {
  assert.deepEqual(watched.map(({ name }) => name).sort(), [
    'Horseshoe Bay',
    'Lone Island',
    'The Falls',
    'Timber Gate',
  ]);
});

for (const hole of watched) {
  const { name, venue, tee, pin, routes } = hole,
    people = seats(hole, random('test'));

  void test(`${name}: every line has people, clear of the ways to play`, () => {
    for (const { along } of hole.gallery!) {
      const [[x0, z0], [x1, z1]] = along;
      const near = people.filter(
        ([x, , z]) => Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) < 20,
      );
      assert.ok(near.length >= 8, `${near.length} by ${x0}, ${z0}`);
    }
    for (const [x, , z] of people)
      for (const [a, b] of [tee, pin, ...(routes ?? []).flatMap(({ via }) => via)])
        assert.ok(Math.hypot(x - a, z - b) > 7, `${x}, ${z}`);
  });

  // Follows the ball and everyone's walk, as the shader has it, from a time on the crowd's clock.
  const closest = (scene: T.Scene, { path }: Shot, began = 0) => {
    const { walkFrom, walkTo } = (scene.children[0] as T.InstancedMesh).geometry.attributes;
    let least = Infinity;
    for (let i = 0; i < path.length / 3; i += 4) {
      const [ballX, ballY, ballZ] = path.subarray(3 * i, 3 * i + 3);
      if (ballY - venue.height(ballX, ballZ) > 2.2) continue;
      people.forEach(([homeX, , homeZ], j) => {
        const going = T.MathUtils.smoothstep(began + i * step, walkFrom.getW(j), walkTo.getW(j));
        const gap = Math.hypot(
          homeX + T.MathUtils.lerp(walkFrom.getX(j), walkTo.getX(j), going) - ballX,
          homeZ + T.MathUtils.lerp(walkFrom.getZ(j), walkTo.getZ(j), going) - ballZ,
        );
        least = Math.min(least, gap);
      });
    }
    return least;
  };

  void test(`${name}: nobody is hit by a ball played from among them as they make way`, () => {
    const stand = standing(venue);
    let struck = 0;
    for (const [x, , z] of people.filter((_, i) => i % Math.ceil(people.length / 12) === 0))
      for (const turn of [-0.35, 0, 0.35]) {
        const scene = new T.Scene(),
          fans = crowd(scene, people, look),
          heading = Math.atan2(pin[0] - x, z - pin[1]);
        fans.clear(room(x, z, heading), stand, venue.height, true);
        fans.update(1.6);
        // Aim elsewhere, then hit before everyone is out of the way.
        fans.clear(room(x, z, heading + turn), stand, venue.height, true);
        fans.update(0.5);
        const shot = fly(
          venue,
          [x, venue.height(x, z) + 0.05, z],
          { speed: 16, loft: 0.1, spin: 0, tilt: 0 },
          heading + turn,
        );
        const [restX, , restZ] = shot.path.subarray(-3);
        fans.clear(dangers(shot, [restX, restZ], fans.spots(), venue.height), stand, venue.height);
        if (closest(scene, shot, 2.1) < 0.35) struck++;
      }
    assert.equal(struck, 0);
  });

  void test(`${name}: nobody is hit by a ball that lands among them`, () => {
    const stand = standing(venue),
      // Aim at people spread along the lines, from a wedge away on the side of the pin.
      targets = people.filter((_, i) => i % Math.ceil(people.length / 12) === 0);
    let parted = 0;
    for (const [x, , z] of targets)
      // A low one that runs on through them, and a high one that drops in.
      for (const degrees of [12, 45])
        for (const away of [25, 70]) {
          const scene = new T.Scene(),
            fans = crowd(scene, people, look),
            heading = Math.atan2(x - pin[0], pin[1] - z),
            loft = T.MathUtils.degToRad(degrees),
            from = [x - away * Math.sin(heading), z + away * Math.cos(heading)] as const;
          // From above any water on the way.
          const y = Math.max(venue.height(...from), venue.waterline?.(...from) ?? -Infinity) + 2,
            speed = 1.1 * Math.sqrt((9.81 * away) / Math.sin(2 * loft));
          const shot = fly(
            venue,
            [from[0], y, from[1]],
            { speed, loft, spin: 0, tilt: 0 },
            heading,
          );
          const [restX, , restZ] = shot.path.subarray(-3);
          const camera = [restX - 5 * Math.sin(heading), restZ + 5 * Math.cos(heading)] as const;
          fans.clear(dangers(shot, camera, fans.spots(), venue.height), stand, venue.height);
          const gap = closest(scene, shot);
          assert.ok(gap > 0.5, `${gap.toFixed(2)} m from someone by ${x}, ${z}`);
          const { walkTo } = (scene.children[0] as T.InstancedMesh).geometry.attributes;
          people.forEach((_, j) => (parted += Number(walkTo.getW(j) > 0)));
        }
    assert.ok(parted > 20, `${parted} moved`);
  });
}
