import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameHole, paintGround } from './golfPicture.ts';
import { everyHole } from './holes/every.ts';

const width = 144,
  height = 160;

for (const hole of await everyHole()) {
  const frame = frameHole(hole, width, height);
  const pixel = ([x, z]: readonly [number, number]) =>
    [Math.floor((x - frame.x) * frame.scale), Math.floor((z - frame.z) * frame.scale)] as const;

  void test(`the picture of ${hole.name} shows every stop`, () => {
    for (const stop of [hole.tee, hole.pin, ...(hole.routes ?? []).flatMap(({ via }) => via)]) {
      const [x, y] = pixel(stop);
      assert.ok(x > 3 && x < width - 3 && y > 3 && y < height - 3, `${stop.join()}`);
    }
  });

  void test(`the picture of ${hole.name} has short grass at the pin`, () => {
    const pixels = paintGround(hole, frame, width, height),
      [x, y] = pixel(hole.pin),
      at = 4 * (y * width + x);
    const [red, green, blue] = pixels.subarray(at, at + 3);
    assert.ok(green > red && green > 1.2 * blue, `${red}, ${green}, ${blue}`);
  });
}
