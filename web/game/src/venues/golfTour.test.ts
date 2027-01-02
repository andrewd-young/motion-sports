import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { sees, top } from '../graphics/flyover.ts';
import { surface } from '../graphics/venue.ts';
import { golfTour } from './golfTour.ts';
import { everyHole } from './holes/every.ts';

for (const hole of await everyHole()) {
  const { venue } = hole,
    takes = golfTour(hole);
  const moments = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

  void test(`${hole.name}: the camera stays out of the ground and water`, () => {
    takes.forEach(({ eye }, take) => {
      for (const t of moments) {
        const { x, y, z } = eye.getPoint(t);
        assert.ok(y > surface(venue, x, z) + 1, `take ${take} at ${t}`);
      }
    });
  });

  void test(`${hole.name}: no tree is in the camera's face`, () => {
    takes.forEach(({ eye, aim }, take) => {
      for (const t of moments)
        assert.ok(sees(venue, eye.getPoint(t), aim.getPoint(t), 6), `take ${take} at ${t}`);
    });
  });

  void test(`${hole.name}: the flight clears the trees, and the pin is in view`, () => {
    const [flight, around] = takes,
      [x, z] = hole.pin,
      pin = new Vector3(x, surface(venue, x, z) + 1, z);
    for (const t of moments) {
      const { x, y, z } = flight.eye.getPoint(t);
      assert.ok(y > top(venue, x, z) + 1, `flight at ${t}`);
      const eye = around.eye.getPoint(t),
        toPin = pin.clone().sub(eye),
        toAim = around.aim.getPoint(t).sub(eye);
      assert.ok(sees(venue, eye, pin), `pin at ${t}`);
      assert.ok(toPin.angleTo(toAim) < 0.3, `pin out of frame at ${t}`);
    }
  });
}
