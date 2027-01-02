import assert from 'node:assert/strict';
import test from 'node:test';
import { nextHour } from './hours.ts';

function remember(storage: unknown) {
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}

void test('the derby goes from night to afternoon to sunset and around again', () => {
  const kept = new Map<string, string>();
  remember({
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => kept.set(name, value),
  });
  assert.deepEqual([nextHour(), nextHour(), nextHour(), nextHour()], [1290, 1060, 1200, 1290]);
});

void test('it starts at night and still moves on where nothing can be remembered', () => {
  const refuse = () => {
    throw new Error('refused');
  };
  remember({ getItem: refuse, setItem: refuse });
  assert.equal(nextHour(), 1290);
  assert.equal(nextHour(1290), 1060);
});
