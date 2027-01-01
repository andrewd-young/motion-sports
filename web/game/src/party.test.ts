import assert from 'node:assert/strict';
import { test } from 'node:test';
import { party } from './party.ts';

const phone = (slot: number, name: string, connected = true, id = `id of ${name} ${slot}`) => ({
  slot,
  id,
  name,
  connected,
});
const names = (group: ReturnType<typeof party>) => group.all().map(({ name }) => name);

void test('numbers people as they join, and keeps the numbers', () => {
  const group = party();
  group.sync([phone(3, 'Mika')]);
  group.sync([phone(0, 'Theo'), phone(3, 'Mika')]);
  assert.deepEqual(
    group.all().map(({ name, number }) => [name, number]),
    [
      ['Mika', 1],
      ['Theo', 2],
    ],
  );
  // After a server restart the slots can be others.
  group.sync([phone(0, 'Mika', true, 'id of Mika 3')]);
  assert.equal(group.at(0)?.number, 1);
  assert.equal(group.get('id of Theo 0')?.connected, false);
});

void test('tells apart people of the same name, and names those without one', () => {
  const group = party();
  group.sync([phone(0, 'Mika'), phone(1, 'mika'), phone(2, ''), phone(3, 'Mika')]);
  assert.deepEqual(names(group), ['Mika', 'mika 2', 'Player 3', 'Mika 3']);
});

void test('the first here leads', () => {
  const group = party();
  assert.equal(group.leader(), undefined);
  group.sync([phone(0, 'Mika'), phone(1, 'Theo')]);
  assert.equal(group.leader()?.name, 'Mika');
  group.sync([phone(0, 'Mika', false), phone(1, 'Theo')]);
  assert.equal(group.leader()?.name, 'Theo');
});

void test('comes back from the last page with everyone away', () => {
  const group = party();
  group.sync([phone(0, 'Mika')]);
  const again = party(JSON.parse(JSON.stringify(group.all())) as never);
  assert.equal(again.get('id of Mika 0')?.connected, false);
  again.sync([phone(0, 'Mika')]);
  assert.equal(again.at(0)?.number, 1);
});

void test('someone who has gone makes room', () => {
  const group = party();
  const eight = [...'ABCDEFGH'].map((name, slot) => phone(slot, name));
  group.sync(eight);
  group.leave(eight[2].id);
  group.sync(eight.filter((_, i) => i !== 2));
  assert.equal(group.all().length, 8, 'still on the card');
  group.sync(eight.with(2, phone(2, 'New')));
  assert.equal(group.at(2)?.number, 3);
  assert.ok(!names(group).includes('C'));
  group.leave(eight[0].id);
  group.forget();
  assert.equal(group.all().length, 7);
});
