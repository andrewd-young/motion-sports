import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surfaceAt } from './golfFlight.ts';
import { holeMap } from './golfMap.ts';
import horseshoeBay from './holes/horseshoeBay.ts';
import valley from './holes/valley.ts';

// Even-odd, as the map is painted.
function inside(outline: readonly number[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) odd = !odd;
  }
  return odd;
}

for (const hole of [valley, horseshoeBay]) {
  const { venue, tee, pin } = hole,
    map = holeMap(hole);
  const painted = (kind: string, x: number, z: number) =>
    map.areas.filter((a) => a.kind === kind && inside(a.outline, x, z)).length % 2 === 1;
  const wet = (x: number, z: number) => !!venue.water && venue.height(x, z) < venue.water.level;
  const kindAt = (x: number, z: number) =>
    wet(x, z) ? 'water' : surfaceAt(venue, x, z).name.toLowerCase();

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
        assert.equal(top, kind, `at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        checked++;
      }
    assert.ok(checked > 2000);
  });

  void test(`the map of ${hole.name} has every bunker, and the tee and pin in view`, () => {
    const { box } = map;
    for (let x = box.left; x < box.right; x += 1.5)
      for (let z = box.far; z < box.near; z += 1.5)
        if (venue.surfaces(x, z)[2] < -1) assert.ok(painted('sand', x, z), `${x}, ${z}`);
    assert.equal(map.areas.filter((a) => a.kind === 'sand').length, 4);
    for (const [x, z] of [tee, pin])
      assert.ok(x > box.left && x < box.right && z > box.far && z < box.near);
    assert.ok(painted('green', ...pin));
    assert.ok(painted('fairway', ...tee));
  });

  void test(`the map of ${hole.name} fits in a message`, () => {
    assert.ok(JSON.stringify(map).length < 10_000);
  });
}
