import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derbyMatch, type Match } from './match.ts';
import { miss, pitches, type Result } from './rules.ts';

const homer = (points: number, distance = 130): Result => ({
  ...miss(''),
  call: 'Home run',
  points,
  distance,
});
function start(...people: string[]) {
  const match = derbyMatch();
  match.begin(people);
  match.advance();
  return match;
}
type Group = ReturnType<typeof start>;
function bat(match: Group, result = miss('Late')) {
  const { id } = match.turn()!;
  match.played(id, result);
  match.advance();
  return id;
}

void test('everyone bats once before anyone bats again', () => {
  const match = start('Mika', 'Theo', 'Ana');
  const order = Array.from({ length: 6 }, () => bat(match));
  assert.deepEqual(order, ['Mika', 'Theo', 'Ana', 'Mika', 'Theo', 'Ana']);
  for (let i = 6; i < 3 * pitches.length; i++) {
    assert.equal(match.over(), false);
    bat(match);
  }
  assert.ok(match.over());
});

void test('someone who was away catches up', () => {
  const match = start('Mika', 'Theo');
  match.skip(false);
  match.advance();
  assert.deepEqual([bat(match), bat(match)], ['Theo', 'Theo']);
  match.back('Mika');
  match.advance();
  assert.deepEqual([bat(match), bat(match), bat(match)], ['Mika', 'Mika', 'Mika']);
});

void test('a skipped batter goes after the next one', () => {
  const match = start('Mika', 'Theo');
  match.skip(true);
  match.advance();
  assert.deepEqual([bat(match), bat(match)], ['Theo', 'Mika']);
});

void test('a late joiner bats from the pitch the others are at', () => {
  const match = start('Mika', 'Theo');
  for (let i = 0; i < 5; i++) bat(match);
  match.arrive(['Mika', 'Theo', 'Sam']);
  assert.equal(match.entry('Sam')?.results.length, 2);
  assert.equal(match.standings().find(({ id }) => id === 'Sam')?.pitches, 0);
});

void test('nobody joins once the last pitch is over', () => {
  const match = start('Mika');
  pitches.forEach(() => bat(match));
  match.arrive(['Mika', 'Sam']);
  assert.ok(match.over());
  assert.equal(match.entry('Sam'), undefined);
});

void test('points decide it, and a page can take over from the last', () => {
  const match = start('Mika', 'Theo', 'Ana');
  bat(match, homer(1));
  bat(match, homer(2));
  bat(match, homer(1));
  const again = derbyMatch(JSON.parse(JSON.stringify(match.match)) as Match);
  assert.deepEqual(
    again.standings().map(({ id, place, tied }) => [id, place, tied]),
    [
      ['Theo', 1, false],
      ['Mika', 2, true],
      ['Ana', 2, true],
    ],
  );
  again.restart();
  again.advance();
  assert.equal(again.counts(), false);
  assert.equal(again.turn()?.id, 'Mika');
});

void test('the longest home run breaks a tie, except in practice', () => {
  const match = start('Mika', 'Theo', 'Ana');
  bat(match, homer(1, 130));
  bat(match, homer(1, 141));
  bat(match, homer(2, 122));
  const places = () => match.standings().map(({ id, place, tied }) => [id, place, tied]);
  assert.deepEqual(places(), [
    ['Ana', 1, false],
    ['Theo', 2, false],
    ['Mika', 3, false],
  ]);
  match.match.practice = true;
  assert.ok(match.standings().every(({ place, tied }) => place === 1 && tied));
});
