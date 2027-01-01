import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { golfCourse } from './golfCourse.ts';

const ids = ['practice', 'one', 'two', 'three'];

beforeEach(() => {
  const stored = new Map<string, string>();
  Object.assign(globalThis, {
    sessionStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
});
// Each hole is a page of its own.
function play(id: string, strokes: number, par: number) {
  const course = golfCourse(ids, id);
  course.finish(strokes, par);
  return course;
}

void test('adds up a round and ends it after the last hole', () => {
  assert.equal(golfCourse(ids, 'one').total(), undefined);
  assert.deepEqual(play('one', 5, 4).total(), { holes: 1, strokes: 5, par: 4, done: false });
  assert.deepEqual(golfCourse(ids, 'two').total(), { holes: 1, strokes: 5, par: 4, done: false });
  play('two', 2, 3);
  assert.deepEqual(play('three', 6, 5).total(), { holes: 3, strokes: 13, par: 12, done: true });
});

void test('goes from practice through the course and around again', () => {
  assert.deepEqual(
    ids.map((id) => golfCourse(ids, id).next),
    ['one', 'two', 'three', 'one'],
  );
});

void test('starts a new round at the first hole', () => {
  play('one', 5, 4);
  play('three', 6, 5);
  assert.equal(golfCourse(ids, 'one').total(), undefined);
  assert.equal(play('one', 3, 4).total()?.strokes, 3);
});

void test('forgets a finished round, even when the first hole is skipped', () => {
  play('one', 5, 4);
  play('three', 6, 5);
  assert.equal(golfCourse(ids, 'two').total(), undefined);
  assert.equal(play('two', 3, 3).total()?.holes, 1);
});

void test('replaces the score of a hole played again', () => {
  play('one', 5, 4);
  const course = play('two', 6, 3);
  course.finish(4, 3);
  assert.deepEqual(course.total(), { holes: 2, strokes: 9, par: 7, done: false });
});

void test('leaves practice out', () => {
  play('one', 5, 4);
  assert.equal(play('practice', 9, 3).total(), undefined);
  assert.equal(golfCourse(ids, 'two').total()?.strokes, 5);
});
