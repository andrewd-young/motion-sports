import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derbyMatch } from './derby/match.ts';
import { miss } from './derby/rules.ts';
import { party } from './party.ts';
import { session } from './session.ts';
import type { Scene, Sport } from './sport.ts';

// An evening with these people, with turns but nothing to see.
function evening(...names: string[]) {
  const people = party(),
    match = derbyMatch(),
    opened: string[] = [];
  let phase: ReturnType<Scene['phase']> = 'ready';
  const nothing = () => undefined;
  const scene = {
    take: () => (phase = 'ready'),
    phase: () => phase,
    touring: () => false,
    clear: nothing,
    tour: nothing,
    play: nothing,
    refresh: nothing,
    hand: nothing,
  } as unknown as Scene;
  const sport = {
    match,
    describe: () => ({ at: '', heading: '', late: '', standings: [] }),
    open: () => {
      game.begin();
    },
    act: nothing,
  } as unknown as Sport;
  const game = session('derby', sport, people, {
    changed: nothing,
    open: (id) => opened.push(id),
  });
  // Everyone here now. Others who were are away.
  const here = (...names: string[]) => {
    const all = new Set([...people.all().map(({ id }) => id), ...names]);
    people.sync(
      [...all].map((id) => ({
        id,
        name: id,
        slot: [...all].indexOf(id),
        connected: names.includes(id),
      })),
    );
    game.people();
  };
  here(...names);
  game.ready(scene);
  return {
    game,
    match,
    opened,
    here,
    up: () => game.who()?.id,
    ask: (id: string, action: object) => {
      game.act(action as never, people.get(id)!);
    },
    bat: () => {
      match.played(game.who()!.id, miss('Late'));
      phase = 'over';
      game.advance();
    },
    moving: () => (phase = 'moving'),
  };
}
const derby = { do: 'sport', sport: 'derby' };

void test('one player plays straight from picking a sport to the end', () => {
  const { game, ask, up, bat } = evening('Mika');
  ask('Mika', derby);
  assert.equal(game.stage(), 'play');
  for (let i = 0; i < 6; i++) {
    assert.equal(up(), 'Mika');
    bat();
  }
  assert.equal(game.stage(), 'final');
  ask('Mika', { do: 'next' });
  assert.equal(game.stage(), 'play');
  ask('Mika', { do: 'lobby' });
  assert.equal(game.stage(), 'lobby');
});

void test('only the host decides for everyone', () => {
  const { game, ask, up, opened } = evening('Mika', 'Theo');
  ask('Theo', derby);
  assert.equal(game.stage(), 'lobby');
  ask('Mika', { do: 'sport', sport: 'chess' });
  assert.equal(game.stage(), 'lobby');
  ask('Mika', { do: 'sport', sport: 'golf' });
  assert.deepEqual(opened, ['golf']);
  ask('Mika', derby);
  for (const what of ['skip', 'restart', 'next', 'end', 'lobby']) ask('Theo', { do: what });
  assert.equal(up(), 'Mika');
  ask('Mika', { do: 'skip' });
  // Even on their own turn.
  for (const what of ['skip', 'restart', 'end', 'lobby']) ask('Theo', { do: what });
  assert.equal(up(), 'Theo');
});

void test('nobody is skipped while the ball moves', () => {
  const { ask, up, moving } = evening('Mika', 'Theo');
  ask('Mika', derby);
  moving();
  ask('Mika', { do: 'skip' });
  assert.equal(up(), 'Mika');
});

void test('someone can join a game that one player began', () => {
  const { ask, up, bat, here, match } = evening('Mika');
  ask('Mika', derby);
  bat();
  here('Mika', 'Theo');
  assert.ok(match.group());
  bat();
  assert.equal(up(), 'Theo');
});

void test('the next phone leads while the host is away', () => {
  const { ask, up, here, game } = evening('Mika', 'Theo');
  ask('Mika', derby);
  here('Theo');
  assert.equal(up(), 'Mika');
  ask('Theo', { do: 'skip' });
  assert.equal(up(), 'Theo');
  here('Mika', 'Theo');
  ask('Theo', { do: 'end' });
  assert.equal(game.stage(), 'play');
});

void test('ending before anyone has a score goes back to the sports', () => {
  const { ask, bat, game } = evening('Mika', 'Theo');
  ask('Mika', derby);
  ask('Mika', { do: 'end' });
  assert.equal(game.stage(), 'lobby');
  ask('Mika', derby);
  bat();
  ask('Mika', { do: 'end' });
  assert.equal(game.stage(), 'final');
});

void test('practice has no end or scores, and leads on to a game', () => {
  const { game, match, ask, up, bat } = evening('Mika', 'Theo');
  ask('Theo', { ...derby, practice: true });
  assert.equal(game.stage(), 'lobby', 'only the host may pick it');
  ask('Mika', { ...derby, practice: true });
  assert.ok(game.group().practice);
  for (let i = 0; i < 20; i++) {
    assert.equal(up(), i % 2 ? 'Theo' : 'Mika');
    bat();
  }
  assert.equal(game.stage(), 'play');
  // Asking for practice again does not start it over.
  ask('Mika', { ...derby, practice: true });
  assert.ok(match.counts());
  ask('Mika', derby);
  assert.equal(game.stage(), 'play');
  assert.ok(!game.group().practice && !match.counts());
  // A game is not left for another by asking twice.
  bat();
  ask('Mika', derby);
  assert.ok(match.counts());
});

void test('ending practice goes back to picking a sport', () => {
  const { game, here, ask, up, bat } = evening('Mika', 'Theo');
  ask('Mika', { ...derby, practice: true });
  bat();
  // The only one left cannot be made to finish.
  here('Mika');
  ask('Mika', { do: 'skip' });
  ask('Mika', { do: 'skip' });
  assert.equal(game.stage(), 'play');
  assert.equal(up(), 'Mika');
  ask('Mika', { do: 'end' });
  assert.equal(game.stage(), 'lobby');
  assert.ok(!game.group().practice);
});
