import assert from 'node:assert/strict';
import test from 'node:test';
import { pace, type Grade } from './pace.ts';

// Play for some seconds with frames this long at each grade.
function play(
  paced: ReturnType<typeof pace>,
  seconds: number,
  takes: (grade: Grade, at: number) => number,
) {
  const seen: Grade[] = [paced.grade()];
  for (let at = 0; at < seconds * 1000;) {
    const time = takes(paced.grade(), at);
    paced.frame(time);
    at += time;
    if (seen.at(-1) !== paced.grade()) seen.push(paced.grade());
  }
  return seen;
}

void test('a fast computer stays at the best', () => {
  assert.deepEqual(
    play(pace('high'), 120, () => 16.7),
    ['high'],
  );
});

void test('a slow one draws less until it keeps up', () => {
  const takes = { high: 40, medium: 30, low: 19 };
  assert.deepEqual(
    play(pace('high'), 120, (grade) => takes[grade]),
    ['high', 'medium', 'low'],
  );
});

void test('a slow moment, or a page out of sight, changes nothing', () => {
  const paced = pace('high');
  assert.deepEqual(
    play(paced, 60, (_, at) => (at % 10_000 < 1500 ? 60 : 16.7)),
    ['high'],
  );
  for (let i = 0; i < 50; i++) for (const time of [1000, 16.7]) paced.frame(time);
  assert.equal(paced.grade(), 'high');
});

void test('a computer that is far too slow draws less too', () => {
  const takes = { high: 600, medium: 400, low: 300 };
  assert.equal(play(pace('high'), 60, (grade) => takes[grade]).at(-1), 'low');
});

void test('when drawing less does not help, it goes back to the best', () => {
  assert.deepEqual(
    play(pace('high'), 300, () => 33.3),
    ['high', 'medium', 'low', 'high'],
  );
});

void test('it tries for more when there is time, and seldom after that fails', () => {
  assert.deepEqual(
    play(pace('low'), 120, () => 16.7),
    ['low', 'medium', 'high'],
  );
  const takes = { high: 30, medium: 16.7, low: 16.7 };
  assert.deepEqual(
    play(pace('medium'), 120, (grade) => takes[grade]),
    ['medium', 'high', 'medium'],
  );
});
