import assert from 'node:assert/strict';
import { test } from 'node:test';
import { golfMatch, type Match } from './golfMatch.ts';

const ids = ['Mika', 'Theo', 'Ana'];
function start(people = ids, holes = ['one', 'two', 'three'], par = 4) {
  const match = golfMatch();
  match.begin(people, holes);
  match.arrive(people, par);
  match.advance();
  return match;
}
type Group = ReturnType<typeof start>;
const turn = (match: Group) => match.turn()?.id;
// Play whoever's turn it is to this far from the pin, or into the hole at 0.
function play(match: Group, toPin: number, strokes = match.turn()!.strokes + 1) {
  match.played(turn(match)!, { strokes, ball: [0, 0, toPin], holed: !toPin }, toPin);
  match.advance();
}
const order = (match: Group) => match.standings().map(({ id, place }) => `${place} ${id}`);

void test('everyone tees off, then the farthest plays', () => {
  const match = start();
  assert.equal(turn(match), 'Mika');
  assert.equal(match.next()?.id, 'Theo');
  play(match, 50);
  assert.equal(turn(match), 'Theo', 'even though Mika is not the nearest');
  play(match, 90);
  play(match, 70);
  assert.equal(turn(match), 'Theo');
  play(match, 80);
  assert.equal(turn(match), 'Theo', 'still the farthest');
  play(match, 1);
  assert.equal(turn(match), 'Ana');
  play(match, 0);
  assert.equal(turn(match), 'Mika');
  play(match, 0);
  play(match, 0);
  assert.equal(turn(match), undefined);
  assert.ok(match.over());
});

void test('the best score tees off first on the next hole, and ties keep their order', () => {
  const match = start();
  play(match, 0, 5);
  play(match, 0, 3);
  play(match, 0, 5);
  match.onward();
  match.arrive(ids, 3);
  assert.equal(match.hole(), 'two');
  match.advance();
  assert.equal(turn(match), 'Theo');
  play(match, 9);
  assert.equal(turn(match), 'Mika');
});

void test('picks up at double par, but not alone', () => {
  const match = start();
  play(match, 100, 9);
  assert.equal(match.entry('Mika')?.done, 'picked up');
  assert.equal(match.entry('Mika')?.scores.one, 8);
  const alone = start(['Mika']);
  play(alone, 100, 9);
  assert.equal(turn(alone), 'Mika');
});

void test('a skipped player waits for someone else to play', () => {
  const match = start();
  play(match, 50);
  match.skip(true);
  match.advance();
  assert.equal(turn(match), 'Ana');
  play(match, 60);
  assert.equal(turn(match), 'Theo', 'who has yet to tee off');
});

void test('the last one left picks up when skipped', () => {
  const match = start(['Mika', 'Theo']);
  play(match, 0, 3);
  match.skip(true);
  match.advance();
  assert.ok(match.over());
  assert.equal(match.entry('Theo')?.scores.one, 8);
});

void test('a player who is not here is passed over until they are', () => {
  const match = start(['Mika', 'Theo']);
  match.skip(false);
  match.advance();
  play(match, 40);
  assert.equal(turn(match), 'Theo');
  match.back('Mika');
  play(match, 0);
  assert.equal(turn(match), 'Mika');
  match.skip(false);
  match.advance();
  assert.ok(match.over());
  assert.deepEqual(order(match), ['1 Theo', '2 Mika']);
});

void test('nobody left here does not finish the hole', () => {
  const match = start(['Mika', 'Theo']);
  match.skip(false);
  match.advance();
  match.skip(false);
  assert.equal(match.advance(), undefined);
  assert.equal(match.over(), false);
});

void test('a shot can be taken back, even the last', () => {
  const match = start();
  play(match, 50);
  match.undo('Mika', { strokes: 0, ball: [0, 0, 300], holed: false }, 300);
  assert.equal(turn(match), 'Mika');
  play(match, 0);
  match.undo('Mika', { strokes: 0, ball: [0, 0, 300], holed: false }, 300);
  assert.equal(match.entry('Mika')?.scores.one, undefined);
  assert.equal(turn(match), 'Mika');
});

void test('someone who joins late starts on the next hole', () => {
  const match = start(['Mika', 'Theo']);
  assert.equal(match.arrive([...ids], 4), true, 'nobody has played yet');
  play(match, 0, 4);
  assert.equal(match.arrive([...ids, 'Sam'], 4), false);
  play(match, 0, 5);
  play(match, 0, 5);
  match.onward();
  match.arrive([...ids, 'Sam'], 3);
  match.advance();
  for (const score of [3, 3, 3, 4]) play(match, 0, score);
  const sam = match.standings().find(({ id }) => id === 'Sam')!;
  assert.deepEqual([sam.holes, sam.strokes, sam.over], [1, 4, 1], 'the hole missed is not counted');
});

void test('ties share a place, and missing most of the round comes last', () => {
  const match = start();
  for (const score of [4, 4, 6]) play(match, 0, score);
  assert.deepEqual(order(match), ['1 Mika', '1 Theo', '3 Ana']);
  assert.ok(match.standings()[0].tied && !match.standings()[2].tied);
  for (let hole = 0; hole < 2; hole++) {
    match.onward();
    match.arrive(hole ? [...ids, 'Sam'] : ids, 4);
    match.advance();
    while (match.turn()) play(match, 0, turn(match) === 'Sam' ? 2 : 4);
  }
  assert.equal(order(match).at(-1), '4 Sam');
  assert.ok(match.last());
});

void test('leaving keeps the scores of anyone who has played', () => {
  const match = start();
  play(match, 50);
  match.leave('Mika');
  match.leave('Ana');
  assert.deepEqual(
    match.match.entries.map(({ id }) => id),
    ['Mika', 'Theo'],
  );
  match.advance();
  play(match, 0);
  assert.ok(match.over());
});

void test('someone who has left gets no turn on later holes', () => {
  const match = start();
  play(match, 0);
  match.leave('Mika');
  play(match, 0);
  play(match, 0);
  match.onward();
  match.arrive(['Theo', 'Ana'], 4);
  match.advance();
  assert.notEqual(turn(match), 'Mika');
});

void test('someone waiting for the next hole takes over if all the others leave', () => {
  const match = start();
  play(match, 50);
  for (const id of ids) match.leave(id);
  assert.equal(match.advance(), undefined);
  assert.ok(match.arrive(['Sam'], 4));
  match.advance();
  assert.equal(turn(match), 'Sam');
});

void test('a hole can be played again, and a page can take over from the last', () => {
  const match = start();
  play(match, 0, 3);
  play(match, 20);
  const again = golfMatch(JSON.parse(JSON.stringify(match.match)) as Match);
  assert.equal(turn(again), 'Ana');
  assert.equal(again.entry('Theo')?.ball?.[2], 20);
  again.restart();
  again.advance();
  assert.equal(turn(again), 'Mika');
  assert.deepEqual(again.entry('Mika')?.scores, {});
});
