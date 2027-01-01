import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShotState } from 'shared/golf/messages';
import { finish } from './aim.ts';

const shot: ShotState = {
  hole: 'Hole 1',
  par: 3,
  strokes: 0,
  phase: 'ready',
  mode: 'choose',
  waiting: false,
  toPin: 155,
  lie: 'Fairway',
  share: 1,
  clubs: ['7 iron', '8 iron'],
  club: 1,
  putting: false,
  goal: 145,
  distances: [20, 50, 95, 140],
  meant: 140,
  turn: 10,
  slopes: false,
  ball: [5, 5],
  // The suggested line is straight up the map, so 10° right of it.
  target: finishAt(10, 140),
  wind: { speed: 0, toward: 0 },
};
function finishAt(degrees: number, distance: number) {
  const angle = (degrees * Math.PI) / 180;
  return [5 + distance * Math.sin(angle), 5 - distance * Math.cos(angle)] as const;
}

void test('a new turn swings the finish round the ball', () => {
  const [x, z] = finish(shot, -10, 95),
    [wantX, wantZ] = finishAt(-10, 95);
  assert.ok(Math.abs(x - wantX) < 1e-9 && Math.abs(z - wantZ) < 1e-9);
});
