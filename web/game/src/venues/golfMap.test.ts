import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surfaceAt } from './golfFlight.ts';
import { holeMap } from './golfMap.ts';
import { everyHole } from './holes/every.ts';

// Even-odd, as the map is painted.
function inside(outline: readonly number[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) odd = !odd;
  }
  return odd;
}

for (const hole of await everyHole()) {
  const { venue, tee, pin } = hole,
    map = holeMap(hole);
  const painted = (kind: string, x: number, z: number) =>
    map.areas.filter((a) => a.kind === kind && inside(a.outline, x, z)).length % 2 === 1;
  const wet = (x: number, z: number) =>
    !!venue.waterline && venue.height(x, z) < venue.waterline(x, z);
  const kindAt = (x: number, z: number) =>
    wet(x, z)
      ? 'water'
      : (hole.hazard?.(x, z) ?? 1) < 0
        ? 'rock'
        : surfaceAt(venue, x, z).name.toLowerCase();
  // Rock is drawn more coarsely, without its small patches and sharp corners.
  const rocky = (x: number, z: number) =>
    [2, 5, 8, 11].some((r) =>
      [0, 1, 2, 3, 4, 5, 6, 7].some((i) => {
        const angle = (i * Math.PI) / 4;
        return kindAt(x + r * Math.cos(angle), z + r * Math.sin(angle)) === 'rock';
      }),
    );
  const bare = (x: number, z: number) => painted(venue.rock?.scan ?? '', x, z);

  void test(`the map of ${hole.name} shows what is there`, () => {
    const { left, right, far, near } = venue.area;
    let checked = 0;
    for (let x = left + 1; x < right; x += 3.7)
      for (let z = far + 1; z < near; z += 3.1) {
        const kind = kindAt(x, z);
        // An outline can stray a little, so leave out points beside an edge.
        const beside = [0, 1, 2, 3, 4, 5, 6, 7].some((i) => {
          const angle = (i * Math.PI) / 4;
          return kindAt(x + 0.8 * Math.cos(angle), z + 0.8 * Math.sin(angle)) !== kind;
        });
        if (beside) continue;
        const top = ['water', 'sand', 'green', 'fairway'].find((k) => painted(k, x, z)) ?? 'rough';
        const at = `at ${x.toFixed(1)}, ${z.toFixed(1)}`;
        assert.equal(top, kind === 'rock' ? 'rough' : kind, at);
        // Water is painted over rock. Only rough may turn to rock, and only close to some.
        if (kind !== 'water' && bare(x, z))
          assert.ok(kind === 'rock' || (kind === 'rough' && rocky(x, z)), at);
        checked++;
      }
    assert.ok(checked > 2000);
  });

  void test(`the map of ${hole.name} has every bunker, and the tee and pin in view`, () => {
    const { box } = map;
    for (let x = box.left; x < box.right; x += 1.5)
      for (let z = box.far; z < box.near; z += 1.5)
        if (venue.surfaces(x, z)[2] < -1 && !wet(x, z))
          assert.ok(painted('sand', x, z), `${x}, ${z}`);
    for (const [x, z] of [tee, pin])
      assert.ok(x > box.left && x < box.right && z > box.far && z < box.near);
    assert.ok(painted('green', ...pin));
    assert.ok(painted('fairway', ...tee));
  });

  if (['The Crater', 'Broken Canyon'].includes(hole.name))
    void test(`the map of ${hole.name} shows its rock`, () => {
      const { left, right, far, near } = map.box;
      let bareGround = 0,
        shown = 0;
      for (let x = left; x < right; x += 5)
        for (let z = far; z < near; z += 5)
          if (kindAt(x, z) === 'rock') {
            bareGround++;
            if (bare(x, z)) shown++;
          }
      assert.ok(bareGround > 100 && shown > 0.9 * bareGround, `${shown} of ${bareGround}`);
    });

  void test(`the map of ${hole.name} shows what is out of bounds`, () => {
    const { left, right, far, near } = venue.area;
    for (let x = left; x < right; x += 7)
      for (let z = far; z < near; z += 7) {
        const past = hole.bounds(x, z) > 0;
        // The outline can stray a little.
        const beside = [0, 1, 2, 3, 4, 5, 6, 7].some((i) => {
          const angle = (i * Math.PI) / 4;
          return hole.bounds(x + 3 * Math.cos(angle), z + 3 * Math.sin(angle)) > 0 !== past;
        });
        if (beside) continue;
        const within = map.course.filter((each) => inside(each, x, z)).length % 2 === 1;
        assert.equal(within, !past, `${x}, ${z}`);
      }
  });

  void test(`the map of ${hole.name} fits in a message`, () => {
    // The relay turns away anything over 16 KB.
    assert.ok(JSON.stringify(map).length < 14_000);
  });
}
