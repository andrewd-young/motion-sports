import * as T from 'three';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pitcher } from './pitcher.ts';
import { pitchAt } from './swing.ts';

const duration = 0.92;
function setup() {
  const machine = pitcher();
  machine.group.position.set(0, 0.17, -18.44);
  machine.group.updateMatrixWorld(true);
  const ball = new T.Object3D();
  return {
    machine,
    ball,
    row: machine.group.children.find((part) => part instanceof T.InstancedMesh)!,
    at: (since: number, left = 6) => {
      ball.scale.setScalar(pitchAt(since - duration, duration, ball.position));
      machine.feed(since, left, ball);
    },
  };
}

void test('the ball rolls from the row into the wheels and out without a jump', () => {
  const { ball, at } = setup();
  at(-2);
  const last = ball.position.clone(),
    dt = 1 / 1000;
  let size = ball.scale.x,
    speed = 0;
  for (let since = -0.8; since < 0.2; since += dt) {
    at(since);
    const moved = ball.position.distanceTo(last) / dt;
    // It only speeds up on the rail, and never outruns the pitch by much.
    if (since < 0) assert.ok(moved > speed - 0.05 && moved < 3.5, `${moved} at ${since}`);
    else assert.ok(moved < 48, `${moved} at ${since}`);
    assert.ok(Math.abs(ball.scale.x - size) < 0.003);
    speed = moved;
    size = ball.scale.x;
    last.copy(ball.position);
  }
  at(0);
  assert.ok(ball.position.distanceTo(new T.Vector3(0, 1, -18.875)) < 1e-6);
  assert.ok(Math.abs(ball.scale.x - 0.045) < 1e-6);
});

void test('waiting balls touch without overlapping, and close up after each pitch', () => {
  const { machine, ball, row, at } = setup();
  const matrix = new T.Matrix4(),
    place = (i: number) => {
      row.getMatrixAt(i, matrix);
      return new T.Vector3().setFromMatrixPosition(matrix).add(machine.group.position);
    };
  at(-1);
  assert.equal(row.count, 5);
  const front = ball.position.clone(),
    spots = [front, ...Array.from({ length: 5 }, (_, i) => place(i))];
  for (let i = 1; i < 6; i++) {
    const apart = spots[i].distanceTo(spots[i - 1]);
    assert.ok(apart >= 0.2 && apart < 0.205, `${apart}`);
  }
  at(0.6);
  for (let i = 0; i < 5; i++) assert.ok(place(i).distanceTo(spots[i]) < 1e-5);
  // The next turn finds them where they stopped.
  machine.feed(-Infinity, 5);
  assert.equal(row.count, 5);
  assert.ok(place(0).distanceTo(front) < 1e-5);
  machine.feed(-Infinity, 0);
  assert.equal(row.count, 0);
});

void test('the ball passes the machine without going through it', () => {
  const { machine, ball, at } = setup();
  const solid: T.Triangle[] = [];
  machine.group.traverse((part) => {
    if (!(part instanceof T.Mesh) || part instanceof T.InstancedMesh) return;
    const { position } = (part.geometry as T.BufferGeometry).attributes;
    for (let i = 0; i < position.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) =>
        new T.Vector3().fromBufferAttribute(position, i + j).applyMatrix4(part.matrixWorld),
      );
      solid.push(new T.Triangle(a, b, c));
    }
  });
  const near = new T.Vector3();
  for (let since = -0.7; since < 0.1; since += 0.01) {
    at(since);
    let clear = Infinity;
    for (const face of solid)
      clear = Math.min(
        clear,
        face.closestPointToPoint(ball.position, near).distanceTo(ball.position) - ball.scale.x,
      );
    // The tires give a little where they grip it.
    assert.ok(clear > -0.012, `${clear} at ${since}`);
  }
});
